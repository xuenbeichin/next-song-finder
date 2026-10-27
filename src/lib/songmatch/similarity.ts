import {
  DIMENSIONS,
  type Dimension,
  type DimensionScores,
  type Filters,
  type Recommendation,
  type Track,
  type Weights,
} from "./types";

const cosine = (a: number[], b: number[]) => {
  let dot = 0, na = 0, nb = 0;
  a.forEach((v, i) => { const w = b[i] ?? 0; dot += v * w; na += v * v; nb += w * w; });
  return na && nb ? dot / Math.sqrt(na * nb) : 0;
};
/** Stretch cosine (mostly 0.6–1) into a readable 0–100 score. */
const stretch = (c: number) => Math.round(Math.max(0, Math.min(1, (c - 0.5) / 0.5)) * 100);

export function dimensionScores(ref: Track, t: Track): DimensionScores {
  const same = ref.artist === t.artist;
  const shared = t.genres.filter((g) => ref.genres.includes(g)).length;
  const union = new Set([...t.genres, ...ref.genres]).size;
  return {
    vocals: same ? Math.max(92, stretch(cosine(ref.features.vocal, t.features.vocal))) : stretch(cosine(ref.features.vocal, t.features.vocal)),
    instrumentation: stretch(cosine(ref.features.instruments, t.features.instruments)),
    genre: Math.round((shared / union) * 100),
    mood: stretch(cosine(ref.features.mood, t.features.mood)),
    tempo: Math.max(0, Math.round(100 - Math.abs(ref.features.bpm - t.features.bpm) * 2)),
    production: stretch(cosine(ref.features.sound, t.features.sound)),
  };
}

/** Weighted mean of dimension scores. All-zero weights fall back to equal weighting. */
export function weightedScore(scores: DimensionScores, weights: Weights): number {
  const total = DIMENSIONS.reduce((s, d) => s + weights[d], 0);
  if (total === 0) return Math.round(DIMENSIONS.reduce((s, d) => s + scores[d], 0) / DIMENSIONS.length);
  return Math.round(DIMENSIONS.reduce((s, d) => s + scores[d] * weights[d], 0) / total);
}

function explain(ref: Track, t: Track, scores: DimensionScores, weights: Weights): string {
  const phrase: Record<Dimension, string> = {
    vocals: t.vocalDesc,
    instrumentation: t.instrDesc,
    genre: `${t.genres[0]} roots`,
    mood: `a ${t.moodDesc} mood`,
    tempo: `a close tempo (${t.features.bpm} vs ${ref.features.bpm} BPM)`,
    production: t.soundDesc,
  };
  const top = [...DIMENSIONS]
    .filter((d) => weights[d] > 0)
    .sort((a, b) => scores[b] * (weights[b] + 10) - scores[a] * (weights[a] + 10))
    .slice(0, 2);
  const body = top.map((d) => phrase[d]).join(" and ");
  const prefix = ref.artist === t.artist ? "Same artist — " : "";
  return `${prefix}Shares ${body}.`;
}

export function recommend(ref: Track, catalog: Track[], weights: Weights): Recommendation[] {
  return catalog
    .filter((t) => t.id !== ref.id)
    .map((t) => {
      const scores = dimensionScores(ref, t);
      return {
        track: t,
        scores,
        overall: weightedScore(scores, weights),
        explanation: explain(ref, t, scores, weights),
        sameArtist: t.artist === ref.artist,
      };
    });
}

export const popularityTier = (p: number) =>
  p < 35 ? "Underground" : p < 65 ? "Emerging" : "Mainstream";

/** Ranking key for "best match" — optionally boosts lesser-known artists. */
export const rankScore = (r: Recommendation, preferUnderground: boolean) =>
  r.overall + (preferUnderground ? (100 - r.track.popularity) * 0.2 : 0);

export function applyFilters(recs: Recommendation[], f: Filters, ref: Track): Recommendation[] {
  const out = recs.filter((r) => {
    const t = r.track;
    if (f.artistMode === "exclude-ref" && t.artist === ref.artist) return false;
    if (f.artistMode === "choose" && f.artists.length && !f.artists.includes(t.artist)) return false;
    if (t.popularity < f.popularity[0] || t.popularity > f.popularity[1]) return false;
    if (f.genres.length && !t.genres.some((g) => f.genres.includes(g))) return false;
    if (t.year && (t.year < f.years[0] || t.year > f.years[1])) return false;
    return true;
  });
  const by: Record<Filters["sort"], (a: Recommendation, b: Recommendation) => number> = {
    best: (a, b) => rankScore(b, f.preferUnderground) - rankScore(a, f.preferUnderground),
    vocals: (a, b) => b.scores.vocals - a.scores.vocals,
    instrumentation: (a, b) => b.scores.instrumentation - a.scores.instrumentation,
    underground: (a, b) => a.track.popularity - b.track.popularity,
    popular: (a, b) => b.track.popularity - a.track.popularity,
    newest: (a, b) => (b.track.year ?? 0) - (a.track.year ?? 0),
    oldest: (a, b) => (a.track.year ?? 9999) - (b.track.year ?? 9999),
  };
  return out.sort((a, b) => by[f.sort](a, b) || b.overall - a.overall);
}
