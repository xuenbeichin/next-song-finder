import { readLyrics } from "./lyric-themes";
import { aiReadLyrics } from "./ai-lyrics.server";
import type { LyricInfo, StyleTags } from "./types";

const UA = "SongMatch/1.0 (music discovery; contact via site)";
const lyricCache = new Map<string, Promise<LyricInfo>>();

/** Lyrics from LRCLIB (open lyrics database). Only theme/mood labels are returned. */
export function lyricInfo(title: string, artist: string, durationSec?: number): Promise<LyricInfo> {
  const key = `${title}|${artist}`.toLowerCase();
  let p = lyricCache.get(key);
  if (!p) {
    p = lrcSlot(() => fetchLyrics(title, artist, durationSec)).catch((e) => {
      console.error("Lyrics lookup failed", title, String(e));
      lyricCache.delete(key); // temporary failure: try again next time
      return { status: "missing" } as LyricInfo;
    });
    lyricCache.set(key, p);
    if (lyricCache.size > 3000) lyricCache.delete(lyricCache.keys().next().value as string);
  }
  return p;
}

// Keep a few LRCLIB requests in flight at most.
let lrcActive = 0;
const lrcQueue: (() => void)[] = [];
async function lrcSlot<T>(fn: () => Promise<T>): Promise<T> {
  if (lrcActive >= 2) await new Promise<void>((r) => lrcQueue.push(r));
  lrcActive++;
  try { return await fn(); } finally { lrcActive--; lrcQueue.shift()?.(); }
}

async function lrc(url: string): Promise<Response> {
  for (let i = 0; ; i++) {
    const res = await fetch(url, { headers: { "User-Agent": UA }, signal: AbortSignal.timeout(15000) });
    if (res.ok || res.status === 404 || i >= 4) {
      if (!res.ok && res.status !== 404) throw new Error(`LRCLIB ${res.status}`);
      return res;
    }
    await new Promise((r) => setTimeout(r, 1500 * (i + 1)));
  }
}

async function fetchLyrics(title: string, artist: string, durationSec?: number): Promise<LyricInfo> {
  const q = new URLSearchParams({ track_name: title, artist_name: artist });
  if (durationSec) q.set("duration", String(durationSec));
  {
    let res = await lrc(`https://lrclib.net/api/get?${q}`);
    let j: Record<string, unknown> | null = res.ok ? await res.json() : null;
    if (!j) {
      // fall back to a looser search
      res = await lrc(`https://lrclib.net/api/search?${new URLSearchParams({ track_name: title, artist_name: artist })}`);
      const arr = res.ok ? ((await res.json()) as Record<string, unknown>[]) : [];
      j = arr.find((x) => typeof x["plainLyrics"] === "string" || x["instrumental"]) ?? null;
    }
    if (!j) return { status: "missing" };
    if (j["instrumental"]) return { status: "instrumental" };
    const text = typeof j["plainLyrics"] === "string" ? (j["plainLyrics"] as string) : "";
    if (!text.trim()) return { status: "missing" };
    const r = readLyrics(text);
    // AI reading handles any language and metaphors; word list is the fallback.
    const ai = await aiReadLyrics(text, title, artist);
    if (ai && ai.themes.length) return { status: "found", themes: ai.themes, valence: ai.valence, cues: r.cues, about: ai.about, basis: "ai" };
    return { status: "found", themes: r.themes, valence: r.valence, cues: r.cues };
  }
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
    return { instruments: [...set], recordingId: recs.length === 1 ? recs[0]!.id : null };
  } catch (e) {
    console.error("Instrument lookup failed", e);
    mbCache.delete(isrc);
    return null;
  }
}

const styleCache = new Map<string, Promise<StyleTags | null>>();
/** MusicBrainz community tags for a recording (by ISRC) and its credited artists. */
export function styleTags(isrc: string): Promise<StyleTags | null> {
  let p = styleCache.get(isrc);
  if (!p) {
    p = (mbChain = mbChain.then(() => new Promise((r) => setTimeout(r, 1100)))).then(() => fetchStyle(isrc));
    styleCache.set(isrc, p);
    if (styleCache.size > 3000) styleCache.delete(styleCache.keys().next().value as string);
  }
  return p;
}

type MbTag = { name: string; count: number };
async function fetchStyle(isrc: string): Promise<StyleTags | null> {
  try {
    const res = await fetch(`https://musicbrainz.org/ws/2/isrc/${encodeURIComponent(isrc)}?inc=tags+artists&fmt=json`, {
      headers: { "User-Agent": UA, Accept: "application/json" }, signal: AbortSignal.timeout(10000),
    });
    if (!res.ok) { if (res.status !== 404) styleCache.delete(isrc); return null; }
    const j = (await res.json()) as { recordings?: { tags?: MbTag[]; "artist-credit"?: { artist?: { tags?: MbTag[] } }[] }[] };
    const recs = j.recordings ?? [];
    if (!recs.length) return null;
    const merge = (lists: MbTag[][]) => {
      const m = new Map<string, number>();
      lists.flat().forEach((t) => m.set(t.name, Math.max(m.get(t.name) ?? 0, t.count)));
      return [...m].filter(([, c]) => c > 0).map(([name, count]) => ({ name, count })).slice(0, 25);
    };
    return {
      recording: merge(recs.map((r) => r.tags ?? [])),
      artist: merge(recs[0]!["artist-credit"]?.map((c) => c.artist?.tags ?? []) ?? []),
    };
  } catch (e) {
    console.error("Style tag lookup failed", e);
    styleCache.delete(isrc);
    return null;
  }
}
