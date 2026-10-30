import { enrichCandidates, getCatalogTrack, getChart, getGenres, getInspiredBy, getInstruments, getLyricInfo, getSimilarCandidates, getStyleTags, searchCatalog } from "./catalog.functions";
import type { LyricInfo, StyleTags, Track } from "./types";

export interface ResolvedPreview {
  url: string;
}

/** The UI only talks to this interface; it is backed by the live Deezer catalog. */
export interface MusicDataSource {
  readonly name: string;
  searchTracks(query: string): Promise<Track[]>;
  getTrack(id: string): Promise<Track | null>;
  /** Candidate songs with basic details only; pass them to enrich() for tempo, genres and more. extraGenres pulls in more songs from those genres. */
  getCandidates(ref: Track, extraGenres?: string[]): Promise<Track[]>;
  /** Fills in tempo, loudness, year, genres and fallback previews (max 10 per call). */
  enrich(tracks: Track[]): Promise<Track[]>;
  /** Theme/mood readings from lyrics, keyed by track id (max 10 per call). */
  lyrics(tracks: Track[]): Promise<Record<string, LyricInfo>>;
  /** Community style tags keyed by track id (tracks need an ISRC; up to 100 per call). */
  styleTags(tracks: Track[]): Promise<Record<string, StyleTags | null>>;
  /** Full genre list from the catalog. */
  genres(): Promise<string[]>;
  /** Current top chart, used for "Surprise me". */
  chart(): Promise<Track[]>;
  /** A song from artists related to the given ones (Surprise me). */
  inspiredBy(artistIds: string[], exclude: string[]): Promise<Track | null>;
  resolvePreview(track: Track): Promise<ResolvedPreview | null>;
  /** Instrument credits; null when not credited. */
  getInstruments(track: Track): Promise<{ instruments: string[]; recordingId: string | null } | null>;
}

const trackCache = new Map<string, Track>();
const remember = (ts: Track[]) => {
  ts.forEach((t) => trackCache.set(t.id, t.lyrics ? t : { ...t, lyrics: trackCache.get(t.id)?.lyrics }));
  return ts;
};
let chartP: Promise<Track[]> | null = null;

// Lyric readings (labels only, never lyric text) are remembered in this browser so repeat searches are instant.
const LYR_KEY = "songmatch:lyrics:v1";
let lyrMem: Record<string, LyricInfo> | null = null;
function lyrCache(): Record<string, LyricInfo> {
  if (lyrMem) return lyrMem;
  try { lyrMem = typeof localStorage === "undefined" ? {} : JSON.parse(localStorage.getItem(LYR_KEY) ?? "{}"); } catch { lyrMem = {}; }
  return lyrMem!;
}
function saveLyrics(got: Record<string, LyricInfo>) {
  const c = lyrCache();
  Object.entries(got).forEach(([id, l]) => { if (l.status !== "missing") c[id] = l; });
  const keys = Object.keys(c);
  if (keys.length > 1500) keys.slice(0, keys.length - 1500).forEach((k) => delete c[k]);
  try { localStorage.setItem(LYR_KEY, JSON.stringify(c)); } catch { /* full */ }
}

export const dataSource: MusicDataSource = {
  name: "Deezer",
  searchTracks: (q) => searchCatalog({ data: { q } }).then(remember),
  async getTrack(id) {
    const c = trackCache.get(id);
    // Candidate entries are cached without lyrics; a reference needs them, so only reuse a full entry.
    if (c && c.genres.length && c.lyrics) return c;
    const t = await getCatalogTrack({ data: { id } });
    if (t) trackCache.set(id, t);
    return t;
  },
  getCandidates: (ref, genres = []) => getSimilarCandidates({ data: { ref, genres } }),
  enrich: (ts) => {
    const ok = ts.filter((t) => /^\d+$/.test(t.artistId));
    return ok.length ? enrichCandidates({ data: { tracks: ok } }).then(remember) : Promise.resolve([]);
  },
  genres: () => getGenres(),
  styleTags: async (ts) => {
    const items = ts.filter((t) => t.isrc).map((t) => ({ id: t.id, isrc: t.isrc! }));
    const got = items.length ? await getStyleTags({ data: { items } }) : {};
    return Object.fromEntries(ts.map((t) => [t.id, got[t.id] ?? null]));
  },
  async lyrics(ts) {
    const c = lyrCache();
    const hit = Object.fromEntries(ts.filter((t) => c[t.id]).map((t) => [t.id, c[t.id]!]));
    const miss = ts.filter((t) => !c[t.id]);
    if (!miss.length) return hit;
    const got = await getLyricInfo({ data: { items: miss.map((t) => ({ id: t.id, title: t.title, artist: t.artist, durationSec: t.durationSec })) } });
    saveLyrics(got);
    return { ...hit, ...got };
  },
  chart() {
    chartP ??= getChart().then(remember).catch((e) => { chartP = null; throw e; });
    return chartP;
  },
  async getInstruments(track) {
    return track.isrc ? getInstruments({ data: { isrc: track.isrc } }) : null;
  },
  inspiredBy: (artistIds, exclude) => getInspiredBy({ data: { artistIds, exclude } }),
  async resolvePreview(track) {
    return track.previewUrl ? { url: track.previewUrl } : null;
  },
};
