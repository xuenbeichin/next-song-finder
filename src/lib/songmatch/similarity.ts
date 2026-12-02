import { displayGenres, genreProfile, genreSimilarity } from "./genre-profile";
import {
  DIMENSIONS,
  DIMENSION_LABELS,
  type CategoryDetail,
  type Dimension,
  type DimensionScores,
  type Filters,
  type Recommendation,
  type Track,
  type Weights,
} from "./types";
import { moodLabel } from "./lyric-themes";
import { listenWhen } from "./listen-when";
import { chordSimilarity, mainLoop } from "./chords";
import { pitchSimilarity } from "./timbre";
import { sameLanguage } from "./language";

const clamp01 = (x: number) => Math.max(0, Math.min(1, x));
const pct = (x: number) => Math.round(clamp01(x) * 100);
const list = (xs: string[]) => (xs.length <= 1 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`);

/** Where the candidate came from. Used for context only, not scoring (similarity is song-to-song). */
export function foundVia(t: Track): string {
  const r = t.relatedRank;
  if (r === -1) return "Same artist.";
  if (r !== undefined) return "By an artist fans of the original also play.";
  if (t.playlist) return `Found in “${t.playlist}”.`;
  return "From the catalog.";
}

const genreOf = genreSimilarity;

const LYRIC_BASIS = "Compares what each song's lyrics are about and their overall mood.";

/** A score of null means there's nothing to compare on, so the category is left out (never a mismatch). */
type Scored = [number | null, CategoryDetail];

function themeOf(ref: Track, t: Track): Scored {
  const a = ref.lyrics, b = t.lyrics;
  if (a?.status === "instrumental" && b?.status === "instrumental") {
    return [100, { text: "Both are instrumental.", confidence: "metadata", basis: "Both songs are instrumental." }];
  }
  if ((a?.status === "instrumental" && b?.status === "found") || (b?.status === "instrumental" && a?.status === "found")) {
    return [15, { text: a?.status === "instrumental" ? "A song with lyrics, unlike the instrumental original." : "Instrumental, unlike the original.", confidence: "metadata", basis: LYRIC_BASIS }];
  }
  if (a?.status !== "found" || b?.status !== "found") {
    return [null, { text: "", confidence: "metadata", basis: LYRIC_BASIS }];
  }
  const shared = b.themes.filter((x) => a.themes.includes(x));
  // closely related feelings (e.g. loneliness ↔ longing) earn half credit instead of none
  const near = b.themes.filter((x) => !shared.includes(x)).reduce((n, x) => n + (a.themes.some((y) => !shared.includes(y) && relatedThemes(x, y)) ? 0.5 : 0), 0);
  const overlap = a.themes.length + b.themes.length ? (2 * (shared.length + near)) / (a.themes.length + b.themes.length) : 0.5;
  const mood = 1 - Math.abs(a.valence - b.valence) / 2;
  const score = overlap * 0.65 + mood * 0.35;
  const cue = shared[0] && b.cues[shared[0]]?.length ? ` (e.g. “${b.cues[shared[0]]!.join("”, “")}”)` : "";
  const themeText = shared.length
    ? `Both about ${list(shared.map((x) => x.toLowerCase()))}${cue}.`
    : b.themes.length && a.themes.length ? `Different themes: ${b.themes[0]!.toLowerCase()} vs ${a.themes[0]!.toLowerCase()}.` : "";
  return [pct(score), { text: `${themeText ? `${themeText} ` : ""}Mood: ${moodLabel(b.valence)} vs ${moodLabel(a.valence)}.`, confidence: "estimated", basis: LYRIC_BASIS }];
}

const RELATED_THEMES: [string, string][] = [
  ["Loneliness", "Longing & memory"], ["Loneliness", "Heartbreak"], ["Longing & memory", "Heartbreak"],
  ["Self-doubt & struggle", "Loneliness"], ["Love & romance", "Longing & memory"], ["Hope & healing", "Freedom & escape"],
];
const relatedThemes = (x: string, y: string) => RELATED_THEMES.some(([p, q]) => (p === x && q === y) || (p === y && q === x));

/** Broad tempo pockets: close grooves count as matches; half/double time counts as the same pocket. */
export function grooveScore(a: number, b: number): number {
  const d = Math.min(Math.abs(a - b), Math.abs(a - b * 2), Math.abs(a * 2 - b));
  if (d <= 5) return 1;
  if (d <= 15) return 0.85;
  if (d <= 30) return 0.5;
  return clamp01(0.5 - (d - 30) / 100);
}

const near = (a: number, b: number) => 1 - Math.abs(a - b);
/** Hook spectrum shape closeness on a log scale (so quiet air/sub bands still count); 1 = same balance. */
export function spectrumMatch(a: number[], b: number[]): number {
  const d = a.reduce((s, v, i) => s + Math.abs(Math.log10(v + 0.002) - Math.log10((b[i] ?? 0) + 0.002)), 0) / a.length;
  return clamp01(1 - d / 0.6);
}
/** Stricter closeness for instrument presence: a gap of half the range already counts as different. */
export const presenceMatch = (a: number, b: number) => clamp01(1 - Math.abs(a - b) / 0.5);
const level = (x: number) => (x >= 0.6 ? "strong" : x >= 0.3 ? "some" : "little");

/**
 * Musical composition, calibrated:
 * texture & production 45%, instrumentation 35%, tempo pocket 20%.
 * Chords add a small extra part; loudness is only a 5% tie-breaker.
 * Missing parts are left out and the rest re-weighted — never counted as a mismatch.
 */
function compositionOf(ref: Track, t: Track): Scored {
  const parts: { name: string; w: number; score: number; note: string }[] = [];
  const pa = ref.timbre?.profile, pb = t.timbre?.profile;
  if (pa && pb) {
    const broad = (near(pa.bright, pb.bright) + near(pa.tonal, pb.tonal) + near(pa.perc, pb.perc)) / 3;
    // chorus-focused detail: the hook's band-by-band spectrum shape and how much it lifts over the verse
    const detail = pa.spectrum && pb.spectrum ? spectrumMatch(pa.spectrum, pb.spectrum) : null;
    const lift = typeof pa.lift === "number" && typeof pb.lift === "number" ? presenceMatch(pa.lift, pb.lift) : null;
    const texture = detail === null ? broad : broad * 0.4 + detail * 0.4 + (lift ?? detail) * 0.2;
    parts.push({ name: "sound texture", w: 45, score: texture, note: `texture ${pct(texture)}%` });
    // presence-weighted: instruments that are prominent in the original matter most
    // drums count as an instrument family too; whichever song has a family prominent decides its weight,
    // so an added piano/strings layer or missing drums is a real difference, not a near-match
    const keys = ["bass", "harmonic", "bright", "perc"] as const;
    const wts = keys.map((k) => 0.3 + Math.max(pa[k], pb[k]));
    const inst = keys.reduce((s, k, i) => s + wts[i]! * presenceMatch(pa[k], pb[k]), 0) / wts.reduce((s, x) => s + x, 0);
    parts.push({ name: "instruments", w: 35, score: inst, note: `instruments ${pct(inst)}% (${level(pb.bass)} bass, ${level(pb.harmonic)} keys/guitar/synth)` });
  }
  // catalog tempo first; otherwise the tempo measured from the preview
  const ba = ref.bpm ?? pa?.bpm, bb = t.bpm ?? pb?.bpm;
  if (ba && bb) {
    const g = grooveScore(ba, bb);
    parts.push({ name: "tempo groove", w: 20, score: g, note: `${Math.round(bb)} vs ${Math.round(ba)} BPM${g >= 0.85 ? " (same groove)" : ""}` });
  }
  // key & harmony fingerprint from the preview: catches shared keys/progressions even when single chords are unclear
  if (pa?.chroma && pb?.chroma) {
    const h = pitchSimilarity(pa.chroma, pb.chroma);
    parts.push({ name: "harmony", w: 20, score: h, note: `harmony ${pct(h)}%` });
  }
  const chord = chordSimilarity(ref.chords, t.chords);
  if (chord !== null && t.chords?.status === "found") {
    const loop = mainLoop(t.chords.numerals).join("–");
    parts.push({ name: "chords", w: 10, score: chord, note: `chords ${loop} in ${t.chords.key}${t.chords.pattern ? ` (${t.chords.pattern})` : ""}` });
  }
  if (typeof ref.gain === "number" && typeof t.gain === "number") {
    parts.push({ name: "loudness", w: 5, score: clamp01(1 - Math.abs(ref.gain - t.gain) / 8), note: "" });
  }
  if (!parts.length) return [null, { text: "", confidence: "metadata", basis: "" }];
  const W = parts.reduce((s, p) => s + p.w, 0);
  const score = parts.reduce((s, p) => s + p.w * p.score, 0) / W;
  const scanNote = pa && pb ? "Sound texture and instruments are estimated from each 30-second preview, focused on its chorus (broad sound families, not exact instruments)." : "";
  return [pct(score), {
    text: `${parts.map((p) => p.note).filter(Boolean).join(" · ") || "Similar loudness"}.`,
    confidence: "estimated",
    basis: `Weighs sound texture (45%), instruments (35%), tempo groove (20%) and key & harmony (20%); chords add a little and loudness is only a tie-breaker. Close tempos count as the same groove. ${scanNote} ${chord !== null ? CHORD_BASIS : ""}`.trim(),
  }];
}

export const CHORD_BASIS = "Chords and key are estimated from each song's 30-second preview (pitch analysis of the audio clip).";


export function categoryBreakdown(ref: Track, t: Track) {
  const [genre, gd] = genreOf(ref, t);
  const [theme, td] = themeOf(ref, t);
  const [composition, cd] = compositionOf(ref, t);
  const known: Known = { theme: theme !== null, genre: genre !== null, composition: composition !== null };
  const scores: DimensionScores = { theme: theme ?? 0, genre: genre ?? 0, composition: composition ?? 0 };
  // How much each comparison can be trusted: broad genre labels and tempo-only composition are thin evidence.
  const bothStyles = genreProfile(ref).styles.length > 0 && genreProfile(t).styles.length > 0;
  const scannedBoth = !!(ref.timbre?.profile && t.timbre?.profile);
  const evidence: Evidence = {
    theme: known.theme ? 1 : 0,
    genre: known.genre ? (bothStyles ? 1 : 0.6) : 0,
    composition: known.composition ? (scannedBoth ? 1 : 0.35) : 0,
  };
  return { scores, known, evidence, details: { theme: td, genre: gd, composition: cd } };
}

export type Known = Record<Dimension, boolean>;
/** 0 = nothing to compare on, 1 = full evidence for that category. */
export type Evidence = Record<Dimension, number>;
const FULL: Evidence = { theme: 1, genre: 1, composition: 1 };

/**
 * Weighted mean over the categories that could actually be compared (missing data is left out, never scored 0),
 * then scaled by how much evidence backs it: from 45% with almost nothing to go on up to 100% with full data,
 * so a song missing a whole category can't outrank one compared on everything just by skipping it.
 * So a song judged only on tempo can never outrank songs compared on theme, style and sound.
 * All-zero weights fall back to equal weighting.
 */
export function weightedScore(scores: DimensionScores, weights: Weights, evidence: Evidence = FULL): number {
  const dims = DIMENSIONS.filter((d) => evidence[d] > 0);
  if (!dims.length) return 0;
  const total = DIMENSIONS.reduce((s, d) => s + weights[d], 0);
  const w = (d: Dimension) => (total === 0 ? 1 : weights[d]);
  const all = DIMENSIONS.reduce((s, d) => s + w(d), 0);
  const have = dims.reduce((s, d) => s + w(d) * evidence[d], 0);
  const mean = have > 0 ? dims.reduce((s, d) => s + scores[d] * w(d) * evidence[d], 0) / have : dims.reduce((s, d) => s + scores[d], 0) / dims.length;
  return Math.round(mean * (0.45 + 0.55 * (have / all)));
}

function summarize(ref: Track, t: Track, scores: DimensionScores, known: Known): string {
  const sorted = DIMENSIONS.filter((d) => known[d]).sort((a, b) => scores[b] - scores[a]);
  const best = sorted[0];
  const worst = sorted[sorted.length - 1] ?? best;
  const about = t.lyrics?.status === "found" && t.lyrics.about
    ? `${t.lyrics.about.replace(/\.?$/, ".")} `
    : t.lyrics?.status === "found" && t.lyrics.themes.length
    ? `About ${list(t.lyrics.themes.slice(0, 2).map((x) => x.toLowerCase()))}, ${moodLabel(t.lyrics.valence)}. `
    : t.lyrics?.status === "instrumental" ? "Instrumental. " : "";
  const prefix = about + (ref.artistId === t.artistId ? "Same artist. " : "");
  if (!best || !worst) return prefix.trim();
  const tail = worst !== best && scores[worst] < 45 ? `; ${DIMENSION_LABELS[worst].toLowerCase()} differs` : "";
  return `${prefix}Closest on ${DIMENSION_LABELS[best].toLowerCase()}${tail}.`;
}

export function recommend(ref: Track, candidates: Track[], weights: Weights): Recommendation[] {
  const usedLines = new Set<string>(); // no two songs in a list share a "Listen when…" line
  return candidates
    .filter((t) => t.id !== ref.id)
    .map((t) => {
      const { scores, known, evidence, details } = categoryBreakdown(ref, t);
      return {
        track: t,
        scores,
        known,
        details,
        overall: weightedScore(scores, weights, evidence),
        explanation: summarize(ref, t, scores, known),
        foundVia: foundVia(t),
        listenWhen: listenWhen(t, usedLines),
        sameArtist: t.artistId === ref.artistId,
      };
    });
}

export const popularityTier = (p: number) => (p < 35 ? "Underground" : p < 65 ? "Emerging" : "Mainstream");

export const rankScore = (r: Recommendation, preferUnderground: boolean) =>
  r.overall + (preferUnderground ? (100 - r.track.popularity) * 0.2 : 0);

/** Category score for sorting; songs that couldn't be compared on it go last. */
const dim = (r: Recommendation, d: Dimension) => (r.known[d] ? r.scores[d] : -1);

export function applyFilters(recs: Recommendation[], f: Filters, ref: Track): Recommendation[] {
  const pool = f.sameLanguage === false ? recs : sameLanguage(recs, ref);
  const out = pool.filter((r) => {
    const t = r.track;
    if (f.artistMode === "exclude-ref" && t.artistId === ref.artistId) return false;
    if (f.artistMode === "choose" && f.artists.length && !f.artists.includes(t.artist)) return false;
    if (t.popularity < f.popularity[0] || t.popularity > f.popularity[1]) return false;
    if (f.genres.length && ![...t.genres, ...displayGenres(t)].some((g) => f.genres.includes(g))) return false;
    if (t.year && (t.year < f.years[0] || t.year > f.years[1])) return false;
    return true;
  });
  const by: Record<Filters["sort"], (a: Recommendation, b: Recommendation) => number> = {
    best: (a, b) => rankScore(b, f.preferUnderground) - rankScore(a, f.preferUnderground),
    genre: (a, b) => dim(b, "genre") - dim(a, "genre"),
    theme: (a, b) => dim(b, "theme") - dim(a, "theme"),
    composition: (a, b) => dim(b, "composition") - dim(a, "composition"),
    underground: (a, b) => a.track.popularity - b.track.popularity,
    popular: (a, b) => b.track.popularity - a.track.popularity,
    newest: (a, b) => (b.track.year ?? 0) - (a.track.year ?? 0),
    oldest: (a, b) => (a.track.year ?? 9999) - (b.track.year ?? 9999),
  };
  const cmp = by[f.sort] ?? by.best;
  return out.sort((a, b) => cmp(a, b) || b.overall - a.overall || a.track.id.localeCompare(b.track.id, "en"));
}
