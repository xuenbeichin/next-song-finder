import { readLyrics } from "./lyric-themes";
import type { LyricInfo } from "./types";

const UA = "SongMatch/1.0 (music discovery; contact via site)";
const lyricCache = new Map<string, Promise<LyricInfo>>();

/** Lyrics from LRCLIB (open lyrics database). Only theme/mood labels are returned. */
export function lyricInfo(title: string, artist: string, durationSec?: number): Promise<LyricInfo> {
  const key = `${title}|${artist}`.toLowerCase();
  let p = lyricCache.get(key);
  if (!p) {
    p = fetchLyrics(title, artist, durationSec);
    lyricCache.set(key, p);
    if (lyricCache.size > 3000) lyricCache.delete(lyricCache.keys().next().value as string);
  }
  return p;
}

async function fetchLyrics(title: string, artist: string, durationSec?: number): Promise<LyricInfo> {
  const q = new URLSearchParams({ track_name: title, artist_name: artist });
  if (durationSec) q.set("duration", String(durationSec));
  try {
    let res = await fetch(`https://lrclib.net/api/get?${q}`, { headers: { "User-Agent": UA } });
    let j: Record<string, unknown> | null = res.ok ? await res.json() : null;
    if (!j) {
      // fall back to a looser search
      res = await fetch(`https://lrclib.net/api/search?${new URLSearchParams({ track_name: title, artist_name: artist })}`, { headers: { "User-Agent": UA } });
      const arr = res.ok ? ((await res.json()) as Record<string, unknown>[]) : [];
      j = arr.find((x) => typeof x["plainLyrics"] === "string" || x["instrumental"]) ?? null;
    }
    if (!j) return { status: "missing" };
    if (j["instrumental"]) return { status: "instrumental" };
    const text = typeof j["plainLyrics"] === "string" ? (j["plainLyrics"] as string) : "";
    if (!text.trim()) return { status: "missing" };
    const r = readLyrics(text);
    return { status: "found", themes: r.themes, valence: r.valence, cues: r.cues };
  } catch (e) {
    console.error("Lyrics lookup failed", e);
    return { status: "missing" };
  }
}

// MusicBrainz asks for at most 1 request per second.
let mbChain: Promise<unknown> = Promise.resolve();
const mbCache = new Map<string, Promise<string[] | null>>();

/** Instrument credits from MusicBrainz for a recording ISRC; null if not found. */
export function instruments(isrc: string): Promise<string[] | null> {
  let p = mbCache.get(isrc);
  if (!p) {
    p = (mbChain = mbChain.then(() => new Promise((r) => setTimeout(r, 1100)))).then(() => fetchInstruments(isrc));
    mbCache.set(isrc, p);
  }
  return p;
}

async function fetchInstruments(isrc: string): Promise<string[] | null> {
  try {
    const res = await fetch(`https://musicbrainz.org/ws/2/isrc/${encodeURIComponent(isrc)}?inc=artist-rels&fmt=json`, {
      headers: { "User-Agent": UA, Accept: "application/json" },
    });
    if (!res.ok) { if (res.status !== 404) mbCache.delete(isrc); return null; }
    const j = (await res.json()) as { recordings?: { relations?: { type: string; attributes?: string[] }[] }[] };
    const set = new Set<string>();
    for (const rec of j.recordings ?? []) {
      for (const rel of rec.relations ?? []) {
        if (rel.type === "instrument") (rel.attributes ?? []).forEach((a) => { if (!["additional", "guest", "solo"].includes(a)) set.add(a); });
        if (rel.type === "vocal") set.add("vocals");
      }
    }
    return [...set];
  } catch (e) {
    console.error("Instrument lookup failed", e);
    mbCache.delete(isrc);
    return null;
  }
}
