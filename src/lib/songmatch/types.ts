export const DIMENSIONS = ["listeners", "genre", "composition"] as const;
export type Dimension = (typeof DIMENSIONS)[number];

export const DIMENSION_LABELS: Record<Dimension, string> = {
  listeners: "Listener overlap",
  genre: "Genre",
  composition: "Sound profile",
};

export const DIMENSION_HINTS: Record<Dimension, string> = {
  listeners: "How closely fans of the original also listen to this artist.",
  genre: "Shared genre labels on the album.",
  composition: "Tempo, loudness and length as reported by the catalog.",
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
  /** 0 when the catalog doesn't know */
  bpm?: number | undefined;
  /** loudness in dB from the catalog */
  gain?: number | undefined;
  durationSec?: number | undefined;
  links: StreamingLinks;
  /** Position in the reference artist's related-artist list (0 = closest); -1 = same artist. */
  relatedRank?: number | undefined;
}

export interface Recommendation {
  track: Track;
  scores: DimensionScores;
  details: Record<Dimension, CategoryDetail>;
  overall: number;
  explanation: string;
  sameArtist: boolean;
}

export type ArtistMode = "any" | "exclude-ref" | "choose";
export type SortKey = "best" | "listeners" | "genre" | "composition" | "underground" | "popular" | "newest" | "oldest";

export interface Filters {
  artistMode: ArtistMode;
  artists: string[];
  popularity: [number, number];
  preferUnderground: boolean;
  genres: string[];
  years: [number, number];
  sort: SortKey;
}

export const YEAR_BOUNDS: [number, number] = [1950, new Date().getFullYear()];
