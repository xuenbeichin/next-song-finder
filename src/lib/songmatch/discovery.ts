import { displayGenres, genreProfile } from "./genre-profile";
import { sameLanguage } from "./language";
import { THEMES } from "./lyric-themes";
import { recommend } from "./similarity";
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

/** A visitor-requested rescan redoes every check for one song's matches, so it is limited to once per ten minutes per song. */
export const RESCAN_COOLDOWN_MS = 10 * 60000;
export const rescanWaitMs = (lastBuiltAt: string | null | undefined, nowMs: number) =>
  lastBuiltAt ? Math.max(0, Date.parse(lastBuiltAt) + RESCAN_COOLDOWN_MS - nowMs) : 0;
export interface RescanResponse {
  started: boolean;
  /** Why nothing started: rebuilt too recently, already under way, queue full, or matching is paused. */
  reason?: "recent" | "running" | "busy" | "unavailable";
  waitMinutes?: number;
  /** The results being replaced; reads that pass it wait for the rebuilt ones. */
  after: string | null;
  discovery: DiscoveryResponse;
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

export const LIBRARY_PICKS = 24;
/** Library picks skip the daily catalog refresh; their stored analysis is reused for this long. */
/** Daily warm-up: popular and newly released songs get their own profile analysed before anyone searches them. */
export const WARMUP_KEY = "warm:daily";
export const WARMUP_DAILY = 100;
export const isWarmupKey = (key: string) => key.startsWith("warm:");

/** Up to `limit` songs with no saved profile yet, earlier lists first; saved songs are skipped, never redone. */
export function warmupPicks(sources: Track[][], known: ReadonlySet<string>, limit = WARMUP_DAILY): Track[] {
  const seen = new Set<string>();
  const picks: Track[] = [];
  for (const list of sources) for (const t of list) {
    if (picks.length >= limit) return picks;
    if (seen.has(t.id) || known.has(t.id)) continue;
    seen.add(t.id);
    picks.push(t);
  }
  return picks;
}

export const LIBRARY_MAX_AGE_MS = 30 * 86400000;
export const candidateMaxAgeMs = (t: Track) => (t.fromLibrary ? LIBRARY_MAX_AGE_MS : 86400000);

/**
 * Adds already-analysed songs whose stored fingerprints sit nearest the reference to the live candidates.
 * Selection only: picks are chosen with the normal song-to-song scoring at equal weights and get no boost,
 * so they are ranked afterwards exactly like every other candidate. Incomplete songs are never picked.
 */
export function withLibraryPicks(reference: Track, candidates: Track[],
  neighbours: { track: Track; checks: AnalysisChecks }[], limit = LIBRARY_PICKS): Track[] {
  const name = (t: Track) => `${t.title.toLowerCase()}|${t.artist.toLowerCase()}`;
  const seen = new Set([reference.id, name(reference), ...candidates.flatMap((t) => [t.id, name(t)])]);
  const pool: Track[] = [];
  for (const n of neighbours) {
    if (seen.has(n.track.id) || seen.has(name(n.track)) || !currentChecksComplete(n.track, n.checks)) continue;
    seen.add(n.track.id); seen.add(name(n.track));
    pool.push(n.track);
  }
  const ranked = sameLanguage(recommend(reference, pool, { theme: 1, genre: 1, composition: 1 }), reference)
    .sort((a, b) => b.overall - a.overall || a.track.id.localeCompare(b.track.id, "en"));
  const perArtist = new Map<string, number>();
  const picks: Track[] = [];
  for (const r of ranked) {
    if (picks.length >= limit) break;
    const count = perArtist.get(r.track.artistId) ?? 0;
    if (count >= 2) continue;
    perArtist.set(r.track.artistId, count + 1);
    const { relatedRank: _rank, playlist: _playlist, ...song } = r.track;
    picks.push({ ...song, fromLibrary: true, ...(song.artistId === reference.artistId ? { relatedRank: -1 } : {}) });
  }
  return [...candidates, ...picks];
}
