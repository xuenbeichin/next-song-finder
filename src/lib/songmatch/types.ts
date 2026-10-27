export const DIMENSIONS = [
  "vocals",
  "instrumentation",
  "genre",
  "mood",
  "tempo",
  "production",
] as const;
export type Dimension = (typeof DIMENSIONS)[number];

export const DIMENSION_LABELS: Record<Dimension, string> = {
  vocals: "Vocals",
  instrumentation: "Instrumentation",
  genre: "Genre",
  mood: "Mood",
  tempo: "Tempo",
  production: "Production",
};

export type Weights = Record<Dimension, number>;
export type DimensionScores = Record<Dimension, number>;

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
  bpm: number;
}

export interface Track {
  id: string;
  title: string;
  artist: string;
  album?: string;
  year?: number;
  genres: string[];
  /** 0 (underground) – 100 (mainstream) */
  popularity: number;
  /** two hues used for the generated artwork gradient */
  hues: [number, number];
  features: TrackFeatures;
  vocalDesc: string;
  instrDesc: string;
  moodDesc: string;
  soundDesc: string;
  /** true for invented sample artists */
  fictional?: boolean;
}

export interface Recommendation {
  track: Track;
  scores: DimensionScores;
  overall: number;
  explanation: string;
  sameArtist: boolean;
}

export type ArtistMode = "any" | "exclude-ref" | "choose";
export type SortKey =
  | "best"
  | "vocals"
  | "instrumentation"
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
