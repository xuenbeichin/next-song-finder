import { readLyrics } from "./lyric-themes";
import { aiReadLyrics } from "./ai-lyrics.server";
import type { LyricInfo, StyleTags } from "./types";
import { GatewayError } from "@lovable.dev/ai-gateway";
import { ProcessingPaused, SongBlocked, providerPace } from "./provider-pacing.server";

const UA = "SongMatch/1.0 (music discovery; contact via site)";
const lyricCache = new Map<string, Promise<LyricInfo | null>>();

/**
 * Lyrics from LRCLIB (open lyrics database). Only theme/mood labels are returned.
 * null = temporary failure (lookup or reading failed): nothing is cached, so the caller can try again.
 */
export function lyricInfo(title: string, artist: string, durationSec?: number): Promise<LyricInfo | null> {
  const key = `${title}|${artist}`.toLowerCase();
  let p = lyricCache.get(key);
  if (!p) {
    // Only the LRCLIB download is queued; the AI reading runs outside the queue so it never blocks other songs.
    p = lrcSlot(() => fetchLyrics(title, artist, durationSec)).then(readText).catch((e) => {
      lyricCache.delete(key);
      if (e instanceof GatewayError || e instanceof ProcessingPaused || e instanceof SongBlocked) throw e;
      console.error("Lyrics lookup failed", title, String(e));
      return null;
    }).then((r) => { if (!r) lyricCache.delete(key); return r; }); // temporary failure: try again next time
    lyricCache.set(key, p);
    if (lyricCache.size > 3000) lyricCache.delete(lyricCache.keys().next().value as string);
  }
  return p;

  async function readText(r: LyricInfo | string): Promise<LyricInfo | null> {
    if (typeof r !== "string") return r;
    const words = readLyrics(r);
    // AI reading handles any language and metaphors; one retry, then the word list if it found anything.
    const read = await aiReadLyrics(r, title, artist);
    if (read === "declined" || read === "unavailable") return words.themes.length
      ? { status: "found", themes: words.themes, valence: words.valence, cues: words.cues }
      : { status: "missing" };
    const ai = read;
    if (ai && ai.themes.length) return { status: "found", themes: ai.themes, valence: ai.valence, cues: words.cues, about: ai.about, basis: "ai" };
    if (words.themes.length) return { status: "found", themes: words.themes, valence: words.valence, cues: words.cues };
    // The reading didn't work (e.g. non-English lyrics and the AI step failed): not a real answer, so retry later.
    if (!ai) return null;
    return { status: "found", themes: [], valence: ai.valence, cues: {}, about: ai.about, basis: "ai" };
  }
}

// Keep a few LRCLIB requests in flight at most.
let lrcActive = 0;
const lrcQueue: (() => void)[] = [];
async function lrcSlot<T>(fn: () => Promise<T>): Promise<T> {
  if (lrcActive >= 4) await new Promise<void>((r) => lrcQueue.push(r));
  lrcActive++;
  try { return await fn(); } finally { lrcActive--; lrcQueue.shift()?.(); }
}

// When LRCLIB says "slow down" (429/503 with Retry-After), every lookup pauses together instead of piling on.
let lrcPauseUntil = 0;
// Space request starts out a little so bursts don't trigger "slow down" in the first place.
let lrcNext = 0;
function lrcPace(): Promise<void> {
  const now = Date.now(), at = Math.max(now, lrcNext);
  lrcNext = at + 180;
  return at > now ? sleep(at - now) : Promise.resolve();
}
const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

async function lrc(url: string, tries = 5): Promise<Response> {
  for (let i = 0; ; i++) {
    const wait = lrcPauseUntil - Date.now();
    if (wait > 0) await sleep(wait);
    await lrcPace();
    await providerPace("lyrics", 180);
    const res = await fetch(url, { headers: { "User-Agent": UA }, signal: AbortSignal.timeout(8000) });
    if (res.ok || res.status === 404 || i >= tries - 1) {
      if (!res.ok && res.status !== 404) throw new Error(`LRCLIB ${res.status}`);
      return res;
    }
    const after = Number(res.headers.get("retry-after"));
    const ms = Number.isFinite(after) && after > 0 ? Math.min(after, 10) * 1000 : 500 * (i + 1);
    if (res.status === 429 || res.status === 503) lrcPauseUntil = Math.max(lrcPauseUntil, Date.now() + ms);
    await sleep(ms);
  }
}

/** Returns the plain lyric text, or a final status when there is none. */
async function fetchLyrics(title: string, artist: string, durationSec?: number): Promise<LyricInfo | string> {
  type Hit = Record<string, unknown>;
  const usable = (x: Hit) => typeof x["plainLyrics"] === "string" || !!x["instrumental"];
  // The database search is fast and reliable; prefer the entry whose length matches this recording.
  const res = await lrc(`https://lrclib.net/api/search?${new URLSearchParams({ track_name: title, artist_name: artist })}`);
  const arr = (res.ok ? ((await res.json()) as Hit[]) : []).filter(usable);
  const gap = (x: Hit) => (durationSec && typeof x["duration"] === "number" ? Math.abs((x["duration"] as number) - durationSec) : 0);
  let j: Hit | null = [...arr].sort((a, b) => gap(a) - gap(b))[0] ?? null;
  if (!j) {
    // Not in the database yet: the exact lookup can also check outside sources (slower, so tried once).
    const q = new URLSearchParams({ track_name: title, artist_name: artist });
    if (durationSec) q.set("duration", String(durationSec));
    const r2 = await lrc(`https://lrclib.net/api/get?${q}`, 2).catch(() => null);
    if (r2 && !r2.ok && r2.status !== 404) throw new Error(`LRCLIB ${r2.status}`);
    j = r2?.ok ? ((await r2.json()) as Hit) : null;
    if (j && !usable(j)) j = null;
  }
  if (!j) return { status: "missing" };
  if (j["instrumental"]) return { status: "instrumental" };
  const text = typeof j["plainLyrics"] === "string" ? (j["plainLyrics"] as string) : "";
  if (!text.trim()) return { status: "missing" };
  return text;
}

// MusicBrainz asks for at most 1 request per second.
let mbChain: Promise<unknown> = Promise.resolve();
const mbCache = new Map<string, Promise<Credits | null>>();
export type Credits = { instruments: string[]; recordingId: string | null };

/** Instrument credits from MusicBrainz for a recording ISRC; null if not found. */
export function instruments(isrc: string): Promise<Credits | null> {
  let p = mbCache.get(isrc);
  if (!p) {
    p = (mbChain = mbChain.then(() => new Promise((r) => setTimeout(r, 1100)))).then(() => fetchInstruments(isrc));
    mbCache.set(isrc, p);
  }
  return p;
}

async function fetchInstruments(isrc: string): Promise<Credits | null> {
  try {
    const res = await fetch(`https://musicbrainz.org/ws/2/isrc/${encodeURIComponent(isrc)}?inc=artist-rels&fmt=json`, {
      headers: { "User-Agent": UA, Accept: "application/json" },
    });
    if (!res.ok) { if (res.status !== 404) mbCache.delete(isrc); return null; }
    const j = (await res.json()) as { recordings?: { id: string; relations?: { type: string; attributes?: string[] }[] }[] };
    const set = new Set<string>();
    for (const rec of j.recordings ?? []) {
      for (const rel of rec.relations ?? []) {
        if (rel.type === "instrument") (rel.attributes ?? []).forEach((a) => { if (!["additional", "guest", "solo"].includes(a)) set.add(a); });
        if (rel.type === "vocal") set.add("vocals");
      }
    }
    const recs = j.recordings ?? [];
    return { instruments: [...set], recordingId: recs.length === 1 ? recs[0]?.id ?? null : null };
  } catch (e) {
    console.error("Instrument lookup failed", e);
    mbCache.delete(isrc);
    return null;
  }
}

/**
 * Songs real listeners play alongside this recording (ListenBrainz open listening data, CC0).
 * Used only to find candidates; every one is still scored on its own sound, genre and theme.
 */
export async function listenerSimilar(isrc: string): Promise<{ title: string; artist: string }[]> {
  try {
    await (mbChain = mbChain.then(() => new Promise((r) => setTimeout(r, 1100))));
    const res = await fetch(`https://musicbrainz.org/ws/2/isrc/${encodeURIComponent(isrc)}?fmt=json`, {
      headers: { "User-Agent": UA, Accept: "application/json" }, signal: AbortSignal.timeout(10000) });
    if (!res.ok) return [];
    const ids = (((await res.json()) as { recordings?: { id: string }[] }).recordings ?? []).slice(0, 3).map((r) => r.id);
    if (!ids.length) return [];
    const lb = await fetch(`https://labs.api.listenbrainz.org/similar-recordings/json?recording_mbids=${ids.join(",")}` +
      "&algorithm=session_based_days_9000_session_300_contribution_5_threshold_15_limit_50_skip_30",
      { headers: { "User-Agent": UA, Accept: "application/json" }, signal: AbortSignal.timeout(10000) });
    if (!lb.ok) return [];
    const rows = (await lb.json()) as { recording_name?: string; artist_credit_name?: string; score?: number }[];
    const seen = new Set<string>(), out: { title: string; artist: string }[] = [];
    for (const r of [...rows].sort((a, b) => (b.score ?? 0) - (a.score ?? 0))) {
      if (!r.recording_name || !r.artist_credit_name) continue;
      const k = `${r.recording_name.toLowerCase()}|${r.artist_credit_name.toLowerCase()}`;
      if (!seen.has(k)) { seen.add(k); out.push({ title: r.recording_name, artist: r.artist_credit_name }); }
    }
    return out.slice(0, 20);
  } catch (e) {
    console.error("Listener-similar lookup failed", e);
    return [];
  }
}

type MbTag = { name: string; count: number };
type MbRec = { isrcs?: string[]; tags?: MbTag[]; "artist-credit"?: { artist?: { id: string } }[] };

const styleCache = new Map<string, StyleTags | null>();
const artistTagCache = new Map<string, MbTag[]>();
const mbWait = () => (mbChain = mbChain.then(() => new Promise((r) => setTimeout(r, 1100))));
const chunk = <T>(xs: T[], n: number) => Array.from({ length: Math.ceil(xs.length / n) }, (_, i) => xs.slice(i * n, i * n + n));

async function mbSearch<T>(path: string): Promise<T | null> {
  await mbWait();
  try {
    await providerPace("styles", 1100);
    const res = await fetch(`https://musicbrainz.org/ws/2/${path}`, { headers: { "User-Agent": UA, Accept: "application/json" }, signal: AbortSignal.timeout(12000) });
    return res.ok ? ((await res.json()) as T) : null;
  } catch (e) {
    if (e instanceof ProcessingPaused) throw e;
    console.error("Style tag lookup failed", String(e));
    return null;
  }
}

const merge = (lists: MbTag[][]) => {
  const m = new Map<string, number>();
  lists.flat().forEach((t) => m.set(t.name, Math.max(m.get(t.name) ?? 0, t.count)));
  return [...m].filter(([, c]) => c > 0).map(([name, count]) => ({ name, count })).slice(0, 25);
};

/**
 * MusicBrainz community tags for many recordings at once (by ISRC) plus their credited artists.
 * Uses the search API so ~20 songs cost one request instead of one each (1 req/s limit).
 */
export async function styleTagsBatch(isrcList: string[]): Promise<Record<string, StyleTags | null>> {
  const wanted = [...new Set(isrcList.map((i) => i.toUpperCase()))];
  const todo = wanted.filter((i) => !styleCache.has(i));
  const recsByIsrc = new Map<string, MbRec[]>();
  const failed = new Set<string>();
  await Promise.all(chunk(todo, 20).map(async (part) => {
    const q = part.map((i) => `isrc:${i}`).join(" OR ");
    const j = await mbSearch<{ recordings?: MbRec[] }>(`recording/?query=${encodeURIComponent(q)}&fmt=json&limit=100`);
    if (!j) { part.forEach((i) => failed.add(i)); return; }
    const set = new Set(part);
    for (const r of j.recordings ?? []) for (const i of r.isrcs ?? []) if (set.has(i)) recsByIsrc.set(i, [...(recsByIsrc.get(i) ?? []), r]);
  }));
  // artist tags, also batched
  const artistIds = [...new Set([...recsByIsrc.values()].flatMap((rs) => rs[0]?.["artist-credit"]?.map((c) => c.artist?.id ?? "") ?? []).filter((a) => a && !artistTagCache.has(a)))];
  await Promise.all(chunk(artistIds, 20).map(async (part) => {
    const j = await mbSearch<{ artists?: { id: string; tags?: MbTag[] }[] }>(`artist/?query=${encodeURIComponent(part.map((a) => `arid:${a}`).join(" OR "))}&fmt=json&limit=100`);
    j?.artists?.forEach((a) => artistTagCache.set(a.id, a.tags ?? []));
  }));
  if (artistTagCache.size > 5000) artistTagCache.clear();
  for (const i of todo) {
    if (failed.has(i)) continue; // temporary failure: try again next time
    const recs = recsByIsrc.get(i);
    styleCache.set(i, recs?.length ? {
      recording: merge(recs.map((r) => r.tags ?? [])),
      artist: merge(recs[0]?.["artist-credit"]?.map((c) => artistTagCache.get(c.artist?.id ?? "") ?? []) ?? []),
    } : null);
  }
  if (styleCache.size > 5000) styleCache.delete(styleCache.keys().next().value as string);
  // songs whose lookup failed are left out, so the caller knows to ask again
  return Object.fromEntries(wanted.filter((i) => styleCache.has(i)).map((i) => [i, styleCache.get(i) ?? null]));
}
