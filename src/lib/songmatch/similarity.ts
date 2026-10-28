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

const cosine = (a: number[], b: number[]) => {
  let dot = 0, na = 0, nb = 0;
  a.forEach((v, i) => { const w = b[i] ?? 0; dot += v * w; na += v * v; nb += w * w; });
  return na && nb ? dot / Math.sqrt(na * nb) : 0;
};
/** Stretch cosine (mostly 0.6–1) into a readable 0–1 score. */
const stretch = (c: number) => Math.max(0, Math.min(1, (c - 0.5) / 0.5));
const pct = (x: number) => Math.round(Math.max(0, Math.min(1, x)) * 100);
const list = (xs: string[]) => (xs.length <= 1 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`);

/** Broad family for each label; anything unlisted is its own broad genre. */
const BROAD: Record<string, string> = {
  "Alternative R&B": "R&B", Soul: "R&B",
  "Indie Pop": "Pop", "Bedroom Pop": "Pop",
  "Progressive Rock": "Rock", "Alternative Rock": "Rock", "Hard Rock": "Rock", "Pop Rock": "Rock", Metal: "Rock",
};
export const broadOf = (g: string) => BROAD[g] ?? g;
const isBroadLabel = (g: string) => broadOf(g) === g;
const subgenres = (t: Track) => t.genres.filter((g) => !isBroadLabel(g));
const broads = (t: Track) => Array.from(new Set(t.genres.map(broadOf)));
const dice = (a: string[], b: string[]) => {
  if (!a.length || !b.length) return 0;
  const n = a.filter((x) => b.includes(x)).length;
  return (2 * n) / (a.length + b.length);
};

function themeOf(ref: Track, t: Track): [number, CategoryDetail] {
  const shared = t.themes.filter((x) => ref.themes.includes(x));
  const mood = stretch(cosine(ref.features.mood, t.features.mood));
  const hasThemes = t.themes.length > 0 && ref.themes.length > 0;
  // Subject overlap dominates; mood only nudges. Sound is deliberately ignored here.
  const score = hasThemes ? 0.75 * dice(t.themes, ref.themes) + 0.25 * mood : 0.6 * mood;
  const text = shared.length
    ? `Both touch on ${list(shared.slice(0, 3))}.`
    : t.themes.length
      ? `Different subject — this one leans toward ${list(t.themes.slice(0, 2))}.`
      : `No theme information on file; only a "${t.moodDesc}" mood note.`;
  return [pct(score), { text, confidence: "metadata", basis: `Inferred from ${t.themeBasis}. No lyrics or audio were analysed.` }];
}

function genreOf(ref: Track, t: Track): [number, CategoryDetail] {
  const sub = dice(subgenres(t), subgenres(ref));
  const broad = dice(broads(t), broads(ref));
  const exact = dice(t.genres, ref.genres);
  // A shared subgenre counts for more than a shared broad family.
  const score = 0.5 * Math.max(sub, exact) + 0.5 * broad;
  const sharedSub = t.genres.filter((g) => ref.genres.includes(g) && !isBroadLabel(g));
  const sharedBroad = broads(t).filter((g) => broads(ref).includes(g));
  const text = sharedSub.length
    ? `Same subgenre: ${list(sharedSub)}.`
    : sharedBroad.length
      ? `Both ${list(sharedBroad)}, but ${t.genres[0]} vs ${ref.genres[0]}.`
      : `Different styles: ${t.genres[0]} vs ${ref.genres[0]}.`;
  return [pct(score), { text, confidence: "metadata", basis: "Based on the genre labels attached to each sample track." }];
}

function compositionOf(ref: Track, t: Track): [number, CategoryDetail] {
  const parts = {
    vocals: stretch(cosine(ref.features.vocal, t.features.vocal)),
    instruments: stretch(cosine(ref.features.instruments, t.features.instruments)),
    sound: stretch(cosine(ref.features.sound, t.features.sound)),
    tempo: Math.max(0, 1 - Math.abs(ref.features.bpm - t.features.bpm) / 50),
  };
  const score = (parts.vocals + parts.instruments + parts.sound + parts.tempo) / 4;
  const phrase = { vocals: t.vocalDesc, instruments: t.instrDesc, sound: t.soundDesc, tempo: "a similar estimated pace" };
  const top = (Object.keys(parts) as (keyof typeof parts)[]).sort((a, b) => parts[b] - parts[a]).slice(0, 2);
  const text = score >= 0.5
    ? `Comparable feel: ${top.map((k) => phrase[k]).join("; ")}.`
    : `Sounds different — ${t.instrDesc} with ${t.vocalDesc}.`;
  return [pct(score), {
    text,
    confidence: "estimated",
    basis: "Estimated from hand-written sound descriptors. Key, chords and exact tempo are not known for sample tracks, and no audio was analysed.",
  }];
}

export function categoryBreakdown(ref: Track, t: Track) {
  const [theme, td] = themeOf(ref, t);
  const [genre, gd] = genreOf(ref, t);
  const [composition, cd] = compositionOf(ref, t);
  const scores: DimensionScores = { theme, genre, composition };
  return { scores, details: { theme: td, genre: gd, composition: cd } };
}

export const dimensionScores = (ref: Track, t: Track) => categoryBreakdown(ref, t).scores;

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
  const prefix = ref.artist === t.artist ? "Same artist. " : "";
  const tail = scores[worst] < 45 ? `; ${DIMENSION_LABELS[worst].toLowerCase()} differs` : "";
  return `${prefix}Closest on ${DIMENSION_LABELS[best].toLowerCase()}${tail}.`;
}

export function recommend(ref: Track, catalog: Track[], weights: Weights): Recommendation[] {
  return catalog
    .filter((t) => t.id !== ref.id)
    .map((t) => {
      const { scores, details } = categoryBreakdown(ref, t);
      return {
        track: t,
        scores,
        details,
        overall: weightedScore(scores, weights),
        explanation: summarize(ref, t, scores),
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
    theme: (a, b) => b.scores.theme - a.scores.theme,
    genre: (a, b) => b.scores.genre - a.scores.genre,
    composition: (a, b) => b.scores.composition - a.scores.composition,
    underground: (a, b) => a.track.popularity - b.track.popularity,
    popular: (a, b) => b.track.popularity - a.track.popularity,
    newest: (a, b) => (b.track.year ?? 0) - (a.track.year ?? 0),
    oldest: (a, b) => (a.track.year ?? 9999) - (b.track.year ?? 9999),
  };
  const cmp = by[f.sort] ?? by.best;
  return out.sort((a, b) => cmp(a, b) || b.overall - a.overall);
}
