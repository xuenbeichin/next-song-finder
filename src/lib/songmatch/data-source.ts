import { getCatalogTrack, getChart, getGenres, getInspiredBy, getInstruments, getLyricInfo, getSimilarCandidates, getStyleTags, searchCatalog } from "./catalog.functions";
import type { LyricInfo, StyleTags, Track } from "./types";

export interface ResolvedPreview {
  url: string;
}

/** The UI only talks to this interface; it is backed by the live Deezer catalog. */
export interface MusicDataSource {
  readonly name: string;
  searchTracks(query: string): Promise<Track[]>;
  getTrack(id: string): Promise<Track | null>;
  /** extraGenres pulls in more songs from those genres (theme-matched). */
  getCandidates(ref: Track, extraGenres?: string[]): Promise<Track[]>;
  /** Theme/mood readings from lyrics, keyed by track id (max 10 per call). */
  lyrics(tracks: Track[]): Promise<Record<string, LyricInfo>>;
  /** MusicBrainz community style tags keyed by track id (max 10, tracks need an ISRC). */
  styleTags(tracks: Track[]): Promise<Record<string, StyleTags | null>>;
  /** Full genre list from the catalog. */
  genres(): Promise<string[]>;
  /** Current top chart, used for the opening song and "Surprise me". */
  chart(): Promise<Track[]>;
  /** A song from artists related to the given ones (Surprise me). */
  inspiredBy(artistIds: string[], exclude: string[]): Promise<Track | null>;
  resolvePreview(track: Track): Promise<ResolvedPreview | null>;
  /** Instrument credits from MusicBrainz; null when not credited there. */
  getInstruments(track: Track): Promise<{ instruments: string[]; recordingId: string | null } | null>;
}

const trackCache = new Map<string, Track>();
const remember = (ts: Track[]) => { ts.forEach((t) => trackCache.set(t.id, t)); return ts; };
let chartP: Promise<Track[]> | null = null;

export const dataSource: MusicDataSource = {
  name: "Deezer",
  searchTracks: (q) => searchCatalog({ data: { q } }).then(remember),
  async getTrack(id) {
    const c = trackCache.get(id);
    if (c && c.genres.length) return c;
    const t = await getCatalogTrack({ data: { id } });
    if (t) trackCache.set(id, t);
    return t;
  },
  getCandidates: (ref, genres = []) => getSimilarCandidates({ data: { ref, genres } }).then(remember),
  genres: () => getGenres(),
  styleTags: async (ts) => {
    const items = ts.filter((t) => t.isrc).map((t) => ({ id: t.id, isrc: t.isrc! }));
    const got = items.length ? await getStyleTags({ data: { items } }) : {};
    return Object.fromEntries(ts.map((t) => [t.id, got[t.id] ?? null]));
  },
  lyrics: (ts) => getLyricInfo({ data: { items: ts.map((t) => ({ id: t.id, title: t.title, artist: t.artist, durationSec: t.durationSec })) } }),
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
