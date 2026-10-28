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

const clamp01 = (x: number) => Math.max(0, Math.min(1, x));
const pct = (x: number) => Math.round(clamp01(x) * 100);
const list = (xs: string[]) => (xs.length <= 1 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`);

/** Where the candidate came from. Used for context only, not scoring (similarity is song-to-song). */
export function foundVia(t: Track): string {
  const r = t.relatedRank;
  if (r === -1) return "Same artist.";
  if (r !== undefined) return `By an artist fans of the original also play (#${r + 1} on Deezer's list).`;
  if (t.playlist) return `Found in “${t.playlist}”.`;
  return "From the catalog.";
}

function genreOf(ref: Track, t: Track): [number, CategoryDetail] {
  if (!ref.genres.length || !t.genres.length) {
    return [0, { text: "Genre not listed in the catalog for one of these songs.", confidence: "metadata", basis: "No album genre labels available." }];
  }
  const shared = t.genres.filter((g) => ref.genres.includes(g));
  const score = (2 * shared.length) / (ref.genres.length + t.genres.length);
  const text = shared.length ? `Both listed as ${list(shared)}.` : `Different labels: ${t.genres[0]} vs ${ref.genres[0]}.`;
  return [pct(score), { text, confidence: "metadata", basis: "Album genre labels from the catalog." }];
}

const LYRIC_BASIS = "Lyrics from LRCLIB, an open lyrics database, scanned for theme words and positive/negative language. Nothing was listened to; it's a word-based reading.";

function themeOf(ref: Track, t: Track): [number, CategoryDetail] {
  const a = ref.lyrics, b = t.lyrics;
  if (a?.status === "instrumental" && b?.status === "instrumental") {
    return [100, { text: "Both are instrumental.", confidence: "metadata", basis: "Marked instrumental in LRCLIB." }];
  }
  if (!a || !b) {
    return [0, { text: "Reading lyrics…", confidence: "metadata", basis: LYRIC_BASIS }];
  }
  if (a.status !== "found" || b.status !== "found") {
    const who = a.status !== "found" ? "the original" : "this song";
    const why = (a.status !== "found" ? a : b).status === "instrumental" ? "is instrumental" : "has no lyrics in the open lyrics database";
    return [0, { text: `Theme unknown: ${who} ${why}.`, confidence: "metadata", basis: LYRIC_BASIS }];
  }
  const shared = b.themes.filter((x) => a.themes.includes(x));
  const overlap = a.themes.length + b.themes.length ? (2 * shared.length) / (a.themes.length + b.themes.length) : 0.5;
  const mood = 1 - Math.abs(a.valence - b.valence) / 2;
  const score = overlap * 0.65 + mood * 0.35;
  const cue = shared[0] && b.cues[shared[0]]?.length ? ` (e.g. “${b.cues[shared[0]]!.join("”, “")}”)` : "";
  const themeText = shared.length
    ? `Both about ${list(shared.map((x) => x.toLowerCase()))}${cue}.`
    : b.themes.length ? `Different themes: ${b.themes[0]!.toLowerCase()} vs ${a.themes[0]?.toLowerCase() ?? "no clear theme"}.` : "No clear lyrical theme found.";
  return [pct(score), { text: `${themeText} Mood: ${moodLabel(b.valence)} vs ${moodLabel(a.valence)}.`, confidence: "estimated", basis: LYRIC_BASIS }];
}

/** Broad tempo pockets: close grooves count as matches; half/double time counts as the same pocket. */
export function grooveScore(a: number, b: number): number {
  const d = Math.min(Math.abs(a - b), Math.abs(a - b * 2), Math.abs(a * 2 - b));
  if (d <= 5) return 1;
  if (d <= 15) return 0.85;
  if (d <= 30) return 0.5;
  return clamp01(0.5 - (d - 30) / 100);
}

const near = (a: number, b: number) => 1 - Math.abs(a - b);
const level = (x: number) => (x >= 0.6 ? "strong" : x >= 0.3 ? "some" : "little");

/**
 * Musical composition, calibrated:
 * texture & production 45%, instrumentation 35%, tempo pocket 20%.
 * Chords add a small extra part; loudness is only a 5% tie-breaker.
 * Missing parts are left out and the rest re-weighted — never counted as a mismatch.
 */
function compositionOf(ref: Track, t: Track): [number, CategoryDetail] {
  const parts: { name: string; w: number; score: number; note: string }[] = [];
  const pa = ref.timbre?.profile, pb = t.timbre?.profile;
  if (pa && pb) {
    const texture = (near(pa.bright, pb.bright) + near(pa.tonal, pb.tonal) + near(pa.perc, pb.perc)) / 3;
    parts.push({ name: "sound texture", w: 45, score: texture, note: `texture ${pct(texture)}%` });
    // presence-weighted: instruments that are prominent in the original matter most
    const keys = ["bass", "harmonic", "bright"] as const;
    const wts = keys.map((k) => 0.3 + pa[k]);
    const inst = keys.reduce((s, k, i) => s + wts[i]! * near(pa[k], pb[k]), 0) / wts.reduce((s, x) => s + x, 0);
    parts.push({ name: "instruments", w: 35, score: inst, note: `instruments ${pct(inst)}% (${level(pb.bass)} bass, ${level(pb.harmonic)} keys/guitar/synth)` });
  }
  if (ref.bpm && t.bpm) {
    const g = grooveScore(ref.bpm, t.bpm);
    parts.push({ name: "tempo groove", w: 20, score: g, note: `${Math.round(t.bpm)} vs ${Math.round(ref.bpm)} BPM${g >= 0.85 ? " (same groove)" : ""}` });
  }
  const chord = chordSimilarity(ref.chords, t.chords);
  if (chord !== null && t.chords?.status === "found") {
    const loop = mainLoop(t.chords.numerals).join("–");
    parts.push({ name: "chords", w: 10, score: chord, note: `chords ${loop} in ${t.chords.key}${t.chords.pattern ? ` (${t.chords.pattern})` : ""}` });
  }
  if (typeof ref.gain === "number" && typeof t.gain === "number") {
    parts.push({ name: "loudness", w: 5, score: clamp01(1 - Math.abs(ref.gain - t.gain) / 8), note: "" });
  }
  if (!parts.length) {
    return [0, { text: "Composition details unknown for this song.", confidence: "metadata", basis: "No preview scan, tempo or loudness is available for it." }];
  }
  const W = parts.reduce((s, p) => s + p.w, 0);
  const score = parts.reduce((s, p) => s + p.w * p.score, 0) / W;
  const scanned = !!(pa && pb);
  const scanNote = scanned
    ? "Sound texture and instruments are estimated by SongMatch from each 30-second preview (broad sound families, not exact instruments)."
    : `Sound texture for ${!pa ? "the original" : "this song"} isn't scanned yet or couldn't be read, so it's left out (not counted as a mismatch).`;
  return [pct(score), {
    text: `${parts.map((p) => p.note).filter(Boolean).join(" · ") || "Only loudness could be compared"}.`,
    confidence: "estimated",
    basis: `Weighs sound texture (45%), instruments (35%) and tempo groove (20%) most; chords add a little and loudness is only a tie-breaker. Close tempos count as the same groove. Tempo and loudness come from Deezer. ${scanNote} ${chord !== null ? CHORD_BASIS : chordGap(ref, t)}`,
  }];
}

export const CHORD_BASIS = "Chords and key are estimated by SongMatch from each song's 30-second preview (pitch analysis of the audio clip), so they can be wrong — especially with heavy distortion or no clear harmony.";
function chordGap(ref: Track, t: Track) {
  const side = ref.chords?.status !== "found" ? ref.chords : t.chords;
  const who = ref.chords?.status !== "found" ? "the original" : "this song";
  if (!side) return `Chords for ${who} are still being estimated; this isn't counted against the match.`;
  return `Chords for ${who} couldn't be estimated from its preview, so chords are left out of this score (not counted as a mismatch).`;
}


export function categoryBreakdown(ref: Track, t: Track) {
  const [genre, gd] = genreOf(ref, t);
  const [theme, td] = themeOf(ref, t);
  const [composition, cd] = compositionOf(ref, t);
  const scores: DimensionScores = { theme, genre, composition };
  return { scores, details: { theme: td, genre: gd, composition: cd } };
}

/** Weighted mean of category scores. All-zero weights fall back to equal weighting. */
export function weightedScore(scores: DimensionScores, weights: Weights): number {
  const total = DIMENSIONS.reduce((s, d) => s + weights[d], 0);
  if (total === 0) return Math.round(DIMENSIONS.reduce((s, d) => s + scores[d], 0) / DIMENSIONS.length);
  return Math.round(DIMENSIONS.reduce((s, d) => s + scores[d] * weights[d], 0) / total);
}

function summarize(ref: Track, t: Track, scores: DimensionScores): string {
  const sorted = [...DIMENSIONS].sort((a, b) => scores[b] - scores[a]);
  const best = sorted[0] as Dimension;
  const worst = sorted[sorted.length - 1] as Dimension;
  const about = t.lyrics?.status === "found" && t.lyrics.themes.length
    ? `About ${list(t.lyrics.themes.slice(0, 2).map((x) => x.toLowerCase()))}, ${moodLabel(t.lyrics.valence)}. `
    : t.lyrics?.status === "instrumental" ? "Instrumental. " : "";
  const prefix = about + (ref.artistId === t.artistId ? "Same artist. " : "");
  const tail = scores[worst] < 45 ? `; ${DIMENSION_LABELS[worst].toLowerCase()} differs` : "";
  return `${prefix}Closest on ${DIMENSION_LABELS[best].toLowerCase()}${tail}.`;
}

export function recommend(ref: Track, candidates: Track[], weights: Weights): Recommendation[] {
  return candidates
    .filter((t) => t.id !== ref.id)
    .map((t) => {
      const { scores, details } = categoryBreakdown(ref, t);
      return {
        track: t,
        scores,
        details,
        overall: weightedScore(scores, weights),
        explanation: summarize(ref, t, scores),
        foundVia: foundVia(t),
        listenWhen: listenWhen(t),
        sameArtist: t.artistId === ref.artistId,
      };
    });
}

export const popularityTier = (p: number) => (p < 35 ? "Underground" : p < 65 ? "Emerging" : "Mainstream");

export const rankScore = (r: Recommendation, preferUnderground: boolean) =>
  r.overall + (preferUnderground ? (100 - r.track.popularity) * 0.2 : 0);

export function applyFilters(recs: Recommendation[], f: Filters, ref: Track): Recommendation[] {
  const out = recs.filter((r) => {
    const t = r.track;
    if (f.artistMode === "exclude-ref" && t.artistId === ref.artistId) return false;
    if (f.artistMode === "choose" && f.artists.length && !f.artists.includes(t.artist)) return false;
    if (t.popularity < f.popularity[0] || t.popularity > f.popularity[1]) return false;
    if (f.genres.length && !t.genres.some((g) => f.genres.includes(g))) return false;
    if (t.year && (t.year < f.years[0] || t.year > f.years[1])) return false;
    return true;
  });
  const by: Record<Filters["sort"], (a: Recommendation, b: Recommendation) => number> = {
    best: (a, b) => rankScore(b, f.preferUnderground) - rankScore(a, f.preferUnderground),
    genre: (a, b) => b.scores.genre - a.scores.genre,
    theme: (a, b) => b.scores.theme - a.scores.theme,
    composition: (a, b) => b.scores.composition - a.scores.composition,
    underground: (a, b) => a.track.popularity - b.track.popularity,
    popular: (a, b) => b.track.popularity - a.track.popularity,
    newest: (a, b) => (b.track.year ?? 0) - (a.track.year ?? 0),
    oldest: (a, b) => (a.track.year ?? 9999) - (b.track.year ?? 9999),
  };
  const cmp = by[f.sort] ?? by.best;
  return out.sort((a, b) => cmp(a, b) || b.overall - a.overall);
}
