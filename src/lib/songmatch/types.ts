export const DIMENSIONS = ["theme", "genre", "composition"] as const;
export type Dimension = (typeof DIMENSIONS)[number];

export const DIMENSION_LABELS: Record<Dimension, string> = {
  theme: "Theme",
  genre: "Genre",
  composition: "Musical Composition",
};

export const DIMENSION_HINTS: Record<Dimension, string> = {
  theme: "Match emotional meaning, mood, and subject.",
  genre: "Match musical style, from broad genres to subgenres.",
  composition: "Match sound and musical details like tempo, instruments, chords, and vocals.",
};

export type Weights = Record<Dimension, number>;
export type DimensionScores = Record<Dimension, number>;

/**
 * How sure we are about a detail.
 * - verified: confirmed by a connected, reliable data source (never used for sample data)
 * - estimated: approximated from descriptors, not measured
 * - metadata: taken from tags/genre labels/descriptions that came with the track
 */
export type Confidence = "verified" | "estimated" | "metadata";

export interface CategoryDetail {
  text: string;
  confidence: Confidence;
  /** Plain description of what the detail is based on. */
  basis: string;
}

/** Feature descriptors. A real audio-feature API would supply these. */
export interface TrackFeatures {
  /** [airy, raspy, falsetto, deep, processed] 0–1 */
  vocal: number[];
  /** [synth, guitar, piano, 808/beats, strings, live drums] 0–1 */
  instruments: number[];
  /** [melancholy, energy, warmth, darkness] 0–1 */
  mood: number[];
  /** [lo-fi, polished, reverb, sparse] 0–1 */
  sound: number[];
  /** Approximate tempo; sample values are estimates. */
  bpm: number;
}

/** Where a 30-second preview comes from. */
export type PreviewSource =
  | { kind: "demo-tone" } // synthesized placeholder, NOT the song
  | { kind: "url"; url: string; verified: boolean };

/** Only include a service when a valid URL exists. */
export interface StreamingLinks {
  spotify?: string;
  youtube?: string;
  appleMusic?: string;
  /** true when links are search pages rather than confirmed track pages */
  isSearch?: boolean;
}

export interface Track {
  id: string;
  title: string;
  artist: string;
  album?: string;
  year?: number;
  /** most specific first, e.g. ["Progressive Rock", "Rock"] */
  genres: string[];
  /** 0 (underground) – 100 (mainstream) */
  popularity: number;
  /** two hues used for the generated artwork gradient */
  hues: [number, number];
  features: TrackFeatures;
  /** Subject/emotional themes. */
  themes: string[];
  /** What the themes are based on, e.g. "editorial sample tags". */
  themeBasis: string;
  vocalDesc: string;
  instrDesc: string;
  moodDesc: string;
  soundDesc: string;
  preview?: PreviewSource | undefined;
  links?: StreamingLinks | undefined;
  /** true for invented sample artists */
  fictional?: boolean;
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
export type SortKey =
  | "best"
  | "theme"
  | "genre"
  | "composition"
  | "underground"
  | "popular"
  | "newest"
  | "oldest";

export interface Filters {
  artistMode: ArtistMode;
  artists: string[];
  popularity: [number, number];
  preferUnderground: boolean;
  genres: string[];
  years: [number, number];
  sort: SortKey;
}
