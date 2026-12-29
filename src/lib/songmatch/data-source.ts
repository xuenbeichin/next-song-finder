import { enrichCandidates, getCachedAnalysis, getCatalogTrack, getChart, getFreshPreview, getGenres, getInspiredBy, getInstruments, getLyricInfo, getSimilarCandidates, getStyleTags, savePreviewScans, searchCatalog } from "./catalog.functions";
import type { ChordInfo } from "./chords";
import type { TimbreInfo } from "./timbre";
import type { LyricInfo, StyleTags, Track } from "./types";
import { readDiscovery, rescanSong, startDiscovery } from "./discovery.functions";
import type { DiscoveryResponse, RescanResponse } from "./discovery";

/** Reusable per-song analysis already done by any visitor. `style` is present (maybe null) only once checked. */
export interface SongAnalysis { lyrics?: LyricInfo; style?: StyleTags | null; chords?: ChordInfo; timbre?: TimbreInfo }

export interface ResolvedPreview {
  url: string;
}

/** The UI only talks to this interface; it is backed by the live Deezer catalog. */
export interface MusicDataSource {
  readonly name: string;
  searchTracks(query: string): Promise<Track[]>;
  getTrack(id: string): Promise<Track | null>;
  /** `after` names results being replaced by a rescan, so the read waits for the rebuilt ones. */
  readDiscovery(id: string, genres: string[], revision?: string, after?: string): Promise<DiscoveryResponse>;
  /** Rebuilds one song's matches from scratch; refused when done too recently. */
  rescan(id: string): Promise<RescanResponse>;
  startDiscovery(id: string, genres: string[]): Promise<DiscoveryResponse>;
  /** Candidate songs with basic details only; pass them to enrich() for tempo, genres and more. extraGenres pulls in more songs from those genres. */
  getCandidates(ref: Track, extraGenres?: string[]): Promise<Track[]>;
  /** Fills in tempo, loudness, year, genres and fallback previews (max 10 per call). */
  enrich(tracks: Track[]): Promise<Track[]>;
  /** Saved analysis for these songs, keyed by track id (any number; fetched in chunks). */
  analysis(ids: string[]): Promise<Record<string, SongAnalysis>>;
  /** Shares a finished preview scan so nobody has to scan that song again. */
  shareScan(id: string, chords: ChordInfo, timbre: TimbreInfo): void;
  /** Theme/mood readings from lyrics, keyed by track id (max 10 per call). Songs whose lookup failed are left out. */
  lyrics(tracks: Track[]): Promise<Record<string, LyricInfo>>;
  /** Community style tags keyed by track id (tracks need an ISRC; up to 100 per call). Failed lookups are left out. */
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
const LYR_KEY = "songmatch:lyrics:v2";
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

const scanQueue: { id: string; chords: ChordInfo; timbre: TimbreInfo }[] = [];
let scanTimer: ReturnType<typeof setTimeout> | null = null;
function flushScans() {
  scanTimer = null;
  const items = scanQueue.splice(0, 40);
  if (items.length) void savePreviewScans({ data: { items: items as never } }).catch(() => {});
  if (scanQueue.length) scanTimer = setTimeout(flushScans, 500);
}

export const dataSource: MusicDataSource = {
  name: "Deezer",
  searchTracks: (q) => searchCatalog({ data: { q } }).then(remember),
  readDiscovery: (id, genres, revision, after) => readDiscovery({ data: { id, genres, ...(revision ? { revision } : {}), ...(after ? { after } : {}) } }),
  rescan: (id) => rescanSong({ data: { id } }),
  startDiscovery: (id, genres) => startDiscovery({ data: { id, genres } }),
  async getTrack(id) {
    const c = trackCache.get(id);
    // Candidate entries are cached without lyrics; a reference needs them, so only reuse a full entry.
    if (c && c.genres.length && c.lyrics) return c;
    const t = await getCatalogTrack({ data: { id } });
    if (t) trackCache.set(id, t.lyrics ? t : { ...t, lyrics: c?.lyrics });
    return t && !t.lyrics && c?.lyrics ? { ...t, lyrics: c.lyrics } : t;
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
    // songs without an ISRC can't be looked up: that's a final "none"; failed lookups stay absent
    return { ...Object.fromEntries(ts.filter((t) => !t.isrc).map((t) => [t.id, null])), ...got };
  },
  async analysis(ids) {
    const uniq = [...new Set(ids)].filter((i) => /^\d+$/.test(i));
    const parts = Array.from({ length: Math.ceil(uniq.length / 120) }, (_, i) => uniq.slice(i * 120, i * 120 + 120));
    const got = await Promise.all(parts.map((p) => getCachedAnalysis({ data: { ids: p } }).catch(() => ({}))));
    return Object.assign({}, ...got) as Record<string, SongAnalysis>;
  },
  shareScan(id, chords, timbre) {
    if (chords.status === "unavailable" || timbre.status === "unavailable") return;
    scanQueue.push({ id, chords, timbre });
    scanTimer ??= setTimeout(flushScans, 1500);
  },
  async lyrics(ts) {
    const c = lyrCache();
    const hit = Object.fromEntries(ts.filter((t) => c[t.id]).map((t) => [t.id, c[t.id]!]));
    const miss = ts.filter((t) => !c[t.id]);
    if (!miss.length) return hit;
    const got = await getLyricInfo({ data: { items: miss.map((t) => ({ id: t.id, title: t.title, artist: t.artist, durationSec: t.durationSec })) } });
    saveLyrics(got);
    ts.forEach((t) => { const l = got[t.id]; const c = trackCache.get(t.id); if (l && c && !c.lyrics) trackCache.set(t.id, { ...c, lyrics: l }); });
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
    // Stored links are signed and expire, so ask for a fresh one at play time.
    const fresh = await getFreshPreview({ data: { id: track.id, title: track.title, artist: track.artist } }).catch(() => null);
    if (fresh) return { url: fresh.url };
    return track.previewUrl ? { url: track.previewUrl } : null;
  },
};
