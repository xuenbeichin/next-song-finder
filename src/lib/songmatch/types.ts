import type { ChordInfo } from "./chords";
import type { TimbreInfo } from "./timbre";
export const DIMENSIONS = ["theme", "genre", "composition"] as const;
export type Dimension = (typeof DIMENSIONS)[number];

export const DIMENSION_LABELS: Record<Dimension, string> = {
  genre: "Genre",
  theme: "Theme",
  composition: "Musical composition",
};

export const DIMENSION_HINTS: Record<Dimension, string> = {
  genre: "Style & sound",
  theme: "Meaning & mood",
  composition: "Chords, tempo & instruments.",
};

export type Weights = Record<Dimension, number>;
export type DimensionScores = Record<Dimension, number>;

/**
 * - verified: confirmed directly by the connected catalog
 * - estimated: derived/approximated from catalog values
 * - metadata: taken from labels attached to the track or album
 */
export type Confidence = "verified" | "estimated" | "metadata";

export interface CategoryDetail {
  text: string;
  confidence: Confidence;
  basis: string;
}

export interface StreamingLinks {
  /** exact track page */
  deezer?: string;
  /** search pages, not confirmed track pages */
  spotify?: string;
  youtube?: string;
  appleMusic?: string;
}

export type LyricInfo =
  | { status: "found"; themes: string[]; valence: number; cues: Record<string, string[]>; about?: string | undefined; basis?: "ai" | undefined }
  | { status: "instrumental" }
  | { status: "missing" };

export type StyleTag = { name: string; count: number };
/** MusicBrainz community tags (not official genres); recording = this song, artist = the main artist(s). */
export interface StyleTags { recording: StyleTag[]; artist: StyleTag[] }

export interface Track {
  id: string;
  title: string;
  artist: string;
  artistId: string;
  album?: string | undefined;
  albumId?: string | undefined;
  year?: number | undefined;
  genres: string[];
  /** 0 (underground) – 100 (mainstream), from catalog rank */
  popularity: number;
  artworkUrl?: string | undefined;
  previewUrl?: string | undefined;
  /** Who supplies the 30s preview clip. */
  previewSource?: "Deezer" | "Apple" | undefined;
  /** 0 when the catalog doesn't know */
  bpm?: number | undefined;
  /** loudness in dB from the catalog */
  gain?: number | undefined;
  durationSec?: number | undefined;
  links: StreamingLinks;
  isrc?: string | undefined;
  lyrics?: LyricInfo | undefined;
  /** Community style tags; null = looked up and none found; undefined = not looked up yet. */
  style?: StyleTags | null | undefined;
  /** Chords estimated from the 30s preview (browser analysis); undefined = not analysed yet. */
  chords?: ChordInfo | undefined;
  /** Sound-texture scan of the 30s preview (browser analysis); undefined = not scanned yet. */
  timbre?: TimbreInfo | undefined;
  /** Position in the reference artist's related-artist list (0 = closest); -1 = same artist. */
  relatedRank?: number | undefined;
  /** Public playlist this candidate was found in (theme/genre search). */
  playlist?: string | undefined;
  /** Picked from songs already analysed for earlier searches (nearest stored fingerprints); never affects scoring. */
  fromLibrary?: boolean | undefined;
}

export interface Recommendation {
  track: Track;
  scores: DimensionScores;
  /** false = nothing to compare on for this category, so it's left out of the match (never a mismatch) */
  known: Record<Dimension, boolean>;
  details: Record<Dimension, CategoryDetail>;
  overall: number;
  explanation: string;
  /** How this candidate was found (fans-also-play, playlist, title search). */
  foundVia: string;
  listenWhen: string | null;
  sameArtist: boolean;
}

export type ArtistMode = "any" | "exclude-ref" | "choose";
export type SortKey = "best" | "genre" | "theme" | "composition" | "underground" | "popular" | "newest" | "oldest";

export interface Filters {
  artistMode: ArtistMode;
  artists: string[];
  popularity: [number, number];
  preferUnderground: boolean;
  genres: string[];
  years: [number, number];
  /** Only songs sung in the same language as the reference (on by default). */
  sameLanguage: boolean;
  sort: SortKey;
}

export const YEAR_BOUNDS: [number, number] = [1950, new Date().getFullYear()];
