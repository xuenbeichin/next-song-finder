import { displayGenres, genreProfile } from "./genre-profile";
import { THEMES } from "./lyric-themes";
import type { Track } from "./types";

export const FEATURE_VERSION = 1;
export const SCORING_VERSION = 3;
export const ANALYSIS_CHECKS = ["details", "lyrics", "style", "sound"] as const;
export type AnalysisChecks = Partial<Record<(typeof ANALYSIS_CHECKS)[number], boolean>>;
export interface DiscoverySnapshot {
  revision: string;
  scoringVersion: number;
  reference: Track;
  candidates: Track[];
}
export interface DiscoveryResponse {
  status: "processing" | "ready" | "unavailable";
  pct: number;
  snapshot: DiscoverySnapshot | null;
}

export const normalizedGenres = (genres: string[]) => [...new Set(genres.map((g) => g.trim()).filter(Boolean))].sort();
export const discoveryKey = (id: string, genres: string[]) => `${SCORING_VERSION}:${id}:${JSON.stringify(normalizedGenres(genres))}`;
export const checksComplete = (checks: AnalysisChecks) => ANALYSIS_CHECKS.every((c) => checks[c] === true);
export type BlockedChecks = Partial<Record<(typeof ANALYSIS_CHECKS)[number], string>>;
/** A declined check settles the song without ranking it or replaying the request. */
export const hasBlockedCheck = (blocked: unknown) =>
  !!blocked && typeof blocked === "object" && Object.keys(blocked).length > 0;

/**
 * Only rate limits that never started are safe to resume automatically after a cooldown.
 * Credit, access, configuration, policy and unknown outcomes need owner recovery.
 */
export function processingFailure(e: { code: string; outcome: string; retryAfter?: number | undefined }) {
  if (e.code === "rate_limited" && e.outcome === "not_started") {
    const ms = Math.min(600000, Math.max(5000, (e.retryAfter ?? 30) * 1000));
    return { kind: "cooldown" as const, ms };
  }
  return { kind: "pause" as const };
}

/** Only expand styles not already represented by the reference. */
export function expansionGenres(genres: string[], reference: Track | null) {
  if (!reference) return [];
  const known = new Set([...reference.genres, ...displayGenres(reference)].map((g) => g.toLowerCase()));
  return normalizedGenres(genres.filter((g) => !known.has(g.trim().toLowerCase())).slice(0, 3));
}

/** Keep the pinned base inputs; add only completed, compatible extra songs. */
export function expandedDiscovery(base: DiscoveryResponse, extra?: DiscoveryResponse): DiscoveryResponse {
  const snapshot = base.snapshot, addition = extra?.snapshot;
  if (!snapshot || !addition || addition.reference.id !== snapshot.reference.id ||
    addition.scoringVersion !== snapshot.scoringVersion) return base;
  const songs = new Map(snapshot.candidates.map((t) => [t.id, t]));
  for (const t of addition.candidates) if (!songs.has(t.id)) songs.set(t.id, t);
  return { ...base, snapshot: { ...snapshot, candidates: [...songs.values()] } };
}

/** Sound scans from before the chorus-focused scanner lack the hook spectrum and are redone. */
export const isCurrentSound = (t: Track) => !t.timbre?.profile || Array.isArray(t.timbre.profile.spectrum);

/** Publication and queue selection must agree on whether a cached scan is usable. */
export const currentChecksComplete = (t: Track, checks: AnalysisChecks) => checksComplete(checks) && isCurrentSound(t);

export function reusableChecks(before: Track, after: Track, checks: AnalysisChecks): AnalysisChecks {
  const equal = (a: unknown[], b: unknown[]) => JSON.stringify(a) === JSON.stringify(b);
  return {
    details: true,
    lyrics: !!checks.lyrics && equal([before.title, before.artist, before.durationSec], [after.title, after.artist, after.durationSec]),
    style: !!checks.style && equal([before.isrc, before.artistId], [after.isrc, after.artistId]),
    sound: !!checks.sound && isCurrentSound(before) && equal([before.previewUrl?.split("?")[0], before.durationSec], [after.previewUrl?.split("?")[0], after.durationSec]),
  };
}

/** Stable source inputs, not discovery provenance or expiring playback URL parameters. */
export function featureInput(t: Track) {
  return JSON.stringify([t.id, t.title, t.artist, t.artistId, t.isrc ?? null, t.durationSec ?? null,
    [...t.genres].sort(), t.bpm ?? null, t.previewUrl?.split("?")[0] ?? null]);
}

/** Sparse genre weights and masked numerical sound/theme vectors; no invented zero evidence. */
export function featureVectors(t: Track) {
  const p = genreProfile(t);
  const theme = t.lyrics?.status === "found" ? {
    labels: Object.keys(THEMES),
    values: Object.keys(THEMES).map((theme) => t.lyrics?.status === "found" && t.lyrics.themes.includes(theme) ? 1 : 0),
    valence: t.lyrics.valence,
  } : null;
  const sound = t.timbre?.profile;
  return {
    vectors: {
      theme,
      genre: { families: Object.fromEntries(p.families), styles: p.styles },
      sound: sound ? { texture: [sound.bass, sound.harmonic, sound.bright, sound.perc, sound.tonal],
        tempo: sound.bpm ?? t.bpm ?? null, harmony: sound.chroma ?? null } : null,
    },
    evidence: { theme: !!theme?.values.some(Boolean), genre: p.families.size > 0 || p.styles.length > 0,
      texture: !!sound, tempo: !!(sound?.bpm || t.bpm), harmony: !!sound?.chroma },
  };
}