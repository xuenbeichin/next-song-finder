import type { Track } from "./types";
import { lyricInfo } from "./open-data.server";

const API = "https://api.deezer.com";
type J = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

const cache = new Map<string, Promise<J | null>>();

async function get(path: string, attempt = 0): Promise<J | null> {
  try {
    const res = await fetch(`${API}${path}`, { headers: { Accept: "application/json" } });
    if (!res.ok) {
      console.error(`Catalog request failed [${res.status}] ${path}`);
      return null;
    }
    const json = (await res.json()) as J;
    if (json["error"]) {
      // code 4 = rate limit; back off and retry
      if (json["error"].code === 4 && attempt < 3) {
        await new Promise((r) => setTimeout(r, 1200 * (attempt + 1)));
        return get(path, attempt + 1);
      }
      console.error(`Catalog error ${path}`, json["error"]);
      return null;
    }
    return json;
  } catch (e) {
    console.error(`Catalog fetch error ${path}`, e);
    return null;
  }
}

function cached(path: string) {
  let p = cache.get(path);
  if (!p) {
    p = get(path).then((r) => { if (!r) cache.delete(path); return r; });
    cache.set(path, p);
    if (cache.size > 2000) cache.delete(cache.keys().next().value as string);
  }
  return p;
}

async function pool<T, R>(items: T[], n: number, fn: (t: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let i = 0;
  await Promise.all(Array.from({ length: Math.min(n, items.length) }, async () => {
    while (i < items.length) { const k = i++; out[k] = await fn(items[k]!); }
  }));
  return out;
}

const popularityFromRank = (rank: number) =>
  Math.max(0, Math.min(100, Math.round(((Math.log10(Math.max(1, rank)) - 4) / 2.1) * 100)));

const enc = encodeURIComponent;

/** Basic track from any Deezer track object (search/top/chart). */
export function toTrack(t: J): Track {
  const q = `${t["title"]} ${t["artist"]?.name ?? ""}`;
  return {
    id: String(t["id"]),
    title: t["title_short"] || t["title"],
    artist: t["artist"]?.name ?? "Unknown artist",
    artistId: String(t["artist"]?.id ?? ""),
    album: t["album"]?.title,
    albumId: t["album"]?.id ? String(t["album"].id) : undefined,
    genres: [],
    popularity: popularityFromRank(Number(t["rank"] ?? 0)),
    artworkUrl: t["album"]?.cover_xl || t["album"]?.cover_big || undefined,
    previewUrl: t["preview"] || undefined,
    durationSec: t["duration"] ? Number(t["duration"]) : undefined,
    bpm: t["bpm"] ? Number(t["bpm"]) : undefined,
    gain: typeof t["gain"] === "number" ? t["gain"] : undefined,
    year: t["release_date"] ? Number(String(t["release_date"]).slice(0, 4)) || undefined : undefined,
    isrc: t["isrc"] || undefined,
    links: {
      deezer: t["link"] || undefined,
      spotify: `https://open.spotify.com/search/${enc(q)}`,
      youtube: `https://www.youtube.com/results?search_query=${enc(q)}`,
      appleMusic: `https://music.apple.com/search?term=${enc(q)}`,
    },
  };
}

/** Adds tempo, loudness, release year and album genres. */
export async function enrich(t: Track): Promise<Track> {
  const [full, album] = await Promise.all([
    cached(`/track/${t.id}`),
    t.albumId ? cached(`/album/${t.albumId}`) : Promise.resolve(null),
  ]);
  const base = full ? { ...toTrack(full), relatedRank: t.relatedRank } : t;
  const genres: string[] = (album?.["genres"]?.data ?? []).map((g: J) => String(g["name"]));
  const year = base.year ?? (album?.["release_date"] ? Number(String(album["release_date"]).slice(0, 4)) || undefined : undefined);
  const lyrics = await lyricInfo(base.title, base.artist, base.durationSec);
  return { ...base, genres, year, lyrics, popularity: t.popularity || base.popularity };
}

export async function search(q: string): Promise<Track[]> {
  const r = await get(`/search?q=${enc(q)}&limit=8`);
  return ((r?.["data"] ?? []) as J[]).map(toTrack);
}

export async function track(id: string): Promise<Track | null> {
  const r = await cached(`/track/${enc(id)}`);
  return r ? enrich(toTrack(r)) : null;
}

export async function chart(): Promise<Track[]> {
  const r = await cached(`/chart/0/tracks?limit=50`);
  return ((r?.["data"] ?? []) as J[]).map(toTrack);
}

/** Candidate songs from the reference artist and the artists their listeners also play. */
export async function candidates(ref: Track): Promise<Track[]> {
  const [related, own] = await Promise.all([
    cached(`/artist/${ref.artistId}/related?limit=20`),
    cached(`/artist/${ref.artistId}/top?limit=6`),
  ]);
  const artists = ((related?.["data"] ?? []) as J[]).slice(0, 20);
  // closer artists contribute more songs
  const tops = await pool(artists, 4, (a, ) => cached(`/artist/${a["id"]}/top?limit=3`));
  const seen = new Set<string>([ref.id, `${ref.title.toLowerCase()}|${ref.artist.toLowerCase()}`]);
  const list: Track[] = [];
  const add = (t: Track) => {
    const key = `${t.title.toLowerCase()}|${t.artist.toLowerCase()}`;
    if (seen.has(t.id) || seen.has(key)) return;
    seen.add(t.id); seen.add(key);
    list.push(t);
  };
  ((own?.["data"] ?? []) as J[]).slice(0, 4).forEach((t) => add({ ...toTrack(t), relatedRank: -1 }));
  tops.forEach((r, i) => ((r?.["data"] ?? []) as J[]).forEach((t) => add({ ...toTrack(t), relatedRank: i })));
  return pool(list.slice(0, 50), 6, enrich);
}
