import { classify, familiesOf, styleLabel, styleSimilarity, UMBRELLA, type Family } from "./genre-taxonomy";
import type { CategoryDetail, StyleTags, Track } from "./types";

type Weighted = { key: string; w: number; source: "track" | "artist" };
export interface GenreProfile {
  families: Map<Family, number>;
  /** specific styles from community tags (track-level outranks artist-level) */
  styles: Weighted[];
  sources: string[];
}

const norm = (tags: { name: string; count: number }[]) => {
  const max = Math.max(1, ...tags.map((t) => t.count));
  return tags.map((t) => ({ name: t.name, w: Math.max(0.2, t.count / max) }));
};

export function genreProfile(t: Track): GenreProfile {
  const families = new Map<Family, number>();
  const add = (f: Family, w: number) => families.set(f, Math.max(families.get(f) ?? 0, w));
  const sources: string[] = [];
  for (const g of t.genres) {
    const c = classify(g);
    if (c?.kind === "family") add(c.key, 1);
    else if (c?.kind === "style") familiesOf(c.key).forEach((f) => add(f, 1));
  }
  if (t.genres.length) sources.push("Deezer genre");
  const styles: Weighted[] = [];
  const style: StyleTags | null | undefined = t.style;
  if (style) {
    const take = (tags: { name: string; count: number }[], source: "track" | "artist", scale: number) => {
      for (const { name, w } of norm(tags)) {
        const c = classify(name);
        if (!c) continue;
        if (c.kind === "family") { add(c.key, w * scale); continue; }
        const prev = styles.find((s) => s.key === c.key);
        if (prev) prev.w = Math.max(prev.w, w * scale);
        else styles.push({ key: c.key, w: w * scale, source });
        familiesOf(c.key).forEach((f) => add(f, w * scale * 0.8));
      }
    };
    const before = styles.length;
    take(style.recording, "track", 1);
    const trackSpecific = styles.length > before;
    // Artist style informs the song but never outweighs track-specific evidence.
    take(style.artist, "artist", trackSpecific ? 0.35 : 0.7);
    if (style.recording.length || style.artist.length) sources.push("MusicBrainz community tags");
  }
  return { families, styles, sources };
}

/** Weighted best-match average from a's styles into b's. */
function directed(a: Weighted[], b: Weighted[]): number {
  let num = 0, den = 0;
  for (const x of a) {
    const best = Math.max(0, ...b.map((y) => styleSimilarity(x.key, y.key) * Math.min(1, y.w + 0.3)));
    num += x.w * best; den += x.w;
  }
  return den ? num / den : 0;
}

function familyOverlap(a: Map<Family, number>, b: Map<Family, number>): number {
  let inter = 0, total = 0;
  for (const f of new Set([...a.keys(), ...b.keys()])) {
    const x = a.get(f) ?? 0, y = b.get(f) ?? 0;
    inter += Math.min(x, y); total += Math.max(x, y);
  }
  return total ? inter / total : 0;
}

/** Share of `thin`'s family weight that also appears in `rich`. */
function coverage(thin: Map<Family, number>, rich: Map<Family, number>): number {
  let inter = 0, total = 0;
  for (const [f, w] of thin) { inter += Math.min(w, rich.get(f) ?? 0) ; total += w; }
  return total ? inter / total : 0;
}

const BROAD_CAP = 0.5;
const list = (xs: string[]) => (xs.length <= 1 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`);
const top = (p: GenreProfile, n = 3) => [...p.styles].sort((x, y) => y.w - x.w).slice(0, n).map((s) => s.key);

/**
 * Hierarchical genre similarity (0–100).
 * - Only broad labels on either side → at most 50%, low confidence.
 * - Both sides have specific community styles → 20% broad family + 80% style match,
 *   so conflicting specific styles pull the score down even when "Pop" is shared.
 */
/** null = no genre data on one side, so genre is left out of the match rather than counted as a mismatch. */
export function genreSimilarity(ref: Track, t: Track): [number | null, CategoryDetail] {
  const a = genreProfile(ref), b = genreProfile(t);
  const basis = "Based on broad genre labels and listener style tags.";
  if (!a.families.size && !a.styles.length || !b.families.size && !b.styles.length) {
    return [null, { text: "", confidence: "metadata", basis }];
  }
  const broad = familyOverlap(a.families, b.families);
  const sharedFam = [...a.families.keys()].filter((f) => b.families.has(f));
  if (!a.styles.length || !b.styles.length) {
    // The side with only broad labels can't contradict the other's finer detail: judge how well
    // its broad families are covered by the richer side ("Pop" fits inside C-Pop/Mandopop), still capped at 50%.
    const thin = a.styles.length ? b.families : b.styles.length ? a.families : null;
    const rich = thin === b.families ? a.families : b.families;
    const score = thin ? Math.max(broad, coverage(thin, rich)) * BROAD_CAP : broad * BROAD_CAP;
    const text = sharedFam.length
      ? `Both broadly ${list(sharedFam)}.`
      : "Different broad genres.";
    return [Math.round(score * 100), { text, confidence: "metadata", basis }];
  }
  const spec = (directed(a.styles, b.styles) + directed(b.styles, a.styles)) / 2;
  const score = 0.2 * broad + 0.8 * spec;
  const shared = a.styles.filter((s) => b.styles.some((y) => y.key === s.key)).map((s) => s.key);
  let text: string;
  if (shared.length) text = `Both tagged ${shared.slice(0, 3).join(", ")}.`;
  else if (spec >= 0.5) text = `Related styles: ${top(b, 2).join(", ")} vs ${top(a, 2).join(", ")}.`;
  else text = `${sharedFam.length ? `Both broadly ${sharedFam[0]}, but ` : ""}different styles: ${top(b, 2).join(", ")} vs ${top(a, 2).join(", ")}.`;
  return [Math.round(score * 100), { text, confidence: "metadata", basis }];
}

/**
 * Genres to show for a song: specific listener styles (e.g. K-Pop) replace broad
 * catalog umbrellas like "Asian Music"; other catalog genres are kept.
 */
export function displayGenres(t: Track, max = 3): string[] {
  const p = genreProfile(t);
  const specific = [...p.styles].sort((x, y) => y.w - x.w).filter((s) => s.w >= 0.3).slice(0, 2).map((s) => styleLabel(s.key));
  if (!specific.length) return t.genres;
  const kept = t.genres.filter((g) => !UMBRELLA.has(g.toLowerCase()));
  return Array.from(new Set([...specific, ...kept])).slice(0, max);
}
