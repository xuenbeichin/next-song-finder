/**
 * Chord/key estimation from a short audio clip (pure, no browser APIs).
 * Method: chromagram (12 pitch classes) -> major/minor triad templates per ~1s
 * window -> key via Krumhansl-Schmuckler profiles -> Roman numerals.
 * This is an estimate from the 30s preview; it never fills in missing chords.
 */
export type ChordInfo =
  | { status: "found"; key: string; mode: "major" | "minor"; chords: string[]; numerals: string[]; pattern: string | null; clarity: number }
  | { status: "unclear" }
  | { status: "unavailable" };

const NOTES = ["C", "C#", "D", "Eb", "E", "F", "F#", "G", "Ab", "A", "Bb", "B"];
const DEGREES = ["I", "bII", "II", "bIII", "III", "IV", "#IV", "V", "bVI", "VI", "bVII", "VII"];
const MAJOR_PROFILE = [6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88];
const MINOR_PROFILE = [6.33, 2.68, 3.52, 5.38, 2.6, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17];

/** Well-known loops, written as Roman numerals relative to the detected key. */
export const PATTERNS: { name: string; numerals: string[]; example: string }[] = [
  { name: "Pop-punk / Axis progression", numerals: ["I", "V", "vi", "IV"], example: "Let It Be – The Beatles" },
  { name: "’50s doo-wop progression", numerals: ["I", "vi", "IV", "V"], example: "Stand by Me – Ben E. King" },
  { name: "Andalusian cadence", numerals: ["i", "bVII", "bVI", "V"], example: "Hit the Road Jack – Ray Charles" },
  { name: "Epic minor loop", numerals: ["i", "bVI", "bIII", "bVII"], example: "Zombie – The Cranberries" },
  { name: "Royal Road progression", numerals: ["IV", "V", "iii", "vi"], example: "common in J-pop ballads" },
  { name: "Three-chord rock (I–IV–V)", numerals: ["I", "IV", "V"], example: "La Bamba – Ritchie Valens" },
];

function fft(re: Float64Array, im: Float64Array) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) { [re[i], re[j]] = [re[j]!, re[i]!]; [im[i], im[j]] = [im[j]!, im[i]!]; }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = (-2 * Math.PI) / len;
    const wr = Math.cos(ang), wi = Math.sin(ang);
    for (let i = 0; i < n; i += len) {
      let cr = 1, ci = 0;
      for (let k = 0; k < len / 2; k++) {
        const a = i + k, b = a + len / 2;
        const tr = re[b]! * cr - im[b]! * ci, ti = re[b]! * ci + im[b]! * cr;
        re[b] = re[a]! - tr; im[b] = im[a]! - ti; re[a] = re[a]! + tr; im[a] = im[a]! + ti;
        const ncr = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = ncr;
      }
    }
  }
}

function chromaFrames(samples: Float32Array, sr: number, size = 4096, hop = 2048): number[][] {
  const frames: number[][] = [];
  const binPc: number[] = [];
  for (let k = 0; k < size / 2; k++) {
    const f = (k * sr) / size;
    binPc.push(f < 65 || f > 2100 ? -1 : ((Math.round(12 * Math.log2(f / 440)) + 9) % 12 + 12) % 12);
  }
  const win = Array.from({ length: size }, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / size));
  for (let s = 0; s + size <= samples.length; s += hop) {
    const re = new Float64Array(size), im = new Float64Array(size);
    for (let i = 0; i < size; i++) re[i] = samples[s + i]! * win[i]!;
    fft(re, im);
    const c = new Array(12).fill(0);
    for (let k = 1; k < size / 2; k++) { const pc = binPc[k]!; if (pc >= 0) c[pc] += Math.sqrt(Math.hypot(re[k]!, im[k]!)); }
    frames.push(c);
  }
  return frames;
}

const norm = (v: number[]) => Math.sqrt(v.reduce((s, x) => s + x * x, 0)) || 1;
const cosine = (a: number[], b: number[]) => a.reduce((s, x, i) => s + x * b[i]!, 0) / (norm(a) * norm(b));
function pearson(a: number[], b: number[]) {
  const ma = a.reduce((s, x) => s + x, 0) / a.length, mb = b.reduce((s, x) => s + x, 0) / b.length;
  let n = 0, da = 0, db = 0;
  a.forEach((x, i) => { n += (x - ma) * (b[i]! - mb); da += (x - ma) ** 2; db += (b[i]! - mb) ** 2; });
  return n / (Math.sqrt(da * db) || 1);
}
const rot = (v: number[], k: number) => v.map((_, i) => v[(i - k + 12) % 12]!);

export function analyseSamples(samples: Float32Array, sr: number): ChordInfo {
  const frames = chromaFrames(samples, sr);
  if (frames.length < 20) return { status: "unclear" };
  const per = Math.max(1, Math.round(sr / 2048)); // ~1 second windows
  const total = new Array(12).fill(0);
  const seq: { root: number; minor: boolean }[] = [];
  let fit = 0;
  for (let i = 0; i < frames.length; i += per) {
    const c = new Array(12).fill(0);
    frames.slice(i, i + per).forEach((f) => f.forEach((x, k) => (c[k] += x)));
    c.forEach((x, k) => (total[k] += x));
    let best = { s: -1, root: 0, minor: false };
    for (let r = 0; r < 12; r++) for (const minor of [false, true]) {
      const t = new Array(12).fill(0); t[r] = 1; t[(r + (minor ? 3 : 4)) % 12] = 1; t[(r + 7) % 12] = 1;
      const s = cosine(c, t);
      if (s > best.s) best = { s, root: r, minor };
    }
    fit += best.s;
    if (best.s > 0.55) seq.push({ root: best.root, minor: best.minor });
  }
  const clarity = fit / Math.ceil(frames.length / per);
  let key = { r: -2, root: 0, mode: "major" as "major" | "minor" };
  for (let k = 0; k < 12; k++) {
    const maj = pearson(total, rot(MAJOR_PROFILE, k)), min = pearson(total, rot(MINOR_PROFILE, k));
    if (maj > key.r) key = { r: maj, root: k, mode: "major" };
    if (min > key.r) key = { r: min, root: k, mode: "minor" };
  }
  // merge repeats and drop 1-second blips that sit between the same chord
  const merged: { root: number; minor: boolean }[] = [];
  seq.forEach((c, i) => {
    const prev = merged[merged.length - 1], next = seq[i + 1];
    if (prev && prev.root === c.root && prev.minor === c.minor) return;
    if (prev && next && prev.root === next.root && prev.minor === next.minor) return;
    merged.push(c);
  });
  const distinct = new Set(merged.map((c) => `${c.root}${c.minor}`)).size;
  if (clarity < 0.6 || distinct < 2 || key.r < 0.5) return { status: "unclear" };
  const chords = merged.map((c) => NOTES[c.root]! + (c.minor ? "m" : ""));
  const numerals = merged.map((c) => numeral((c.root - key.root + 12) % 12, c.minor));
  return { status: "found", key: `${NOTES[key.root]} ${key.mode}`, mode: key.mode, chords, numerals, pattern: findPattern(numerals), clarity: Math.round(clarity * 100) / 100 };
}

export function numeral(interval: number, minor: boolean): string {
  const d = DEGREES[interval]!;
  return minor ? d.replace(/[IV]+/, (m) => m.toLowerCase()) : d;
}

/** Name of a known loop the progression contains (any rotation), else null. */
export function findPattern(numerals: string[]): string | null {
  const s = `|${numerals.join("|")}|`;
  for (const p of PATTERNS) {
    for (let r = 0; r < p.numerals.length; r++) {
      const loop = [...p.numerals.slice(r), ...p.numerals.slice(0, r)];
      if (s.includes(`|${loop.join("|")}|`)) return p.name;
    }
  }
  return null;
}

/** Most common short loop, for display. */
export function mainLoop(numerals: string[], len = 4): string[] {
  if (numerals.length <= len) return numerals;
  const counts = new Map<string, number>();
  for (let i = 0; i + len <= numerals.length; i++) {
    const k = numerals.slice(i, i + len).join("|");
    counts.set(k, (counts.get(k) ?? 0) + 1);
  }
  const best = [...counts.entries()].sort((a, b) => b[1] - a[1])[0]!;
  return best[0].split("|");
}

function bag(xs: string[]) {
  const m = new Map<string, number>();
  xs.forEach((x) => m.set(x, (m.get(x) ?? 0) + 1));
  return m;
}
function bagCos(a: Map<string, number>, b: Map<string, number>) {
  let dot = 0, na = 0, nb = 0;
  a.forEach((v, k) => { dot += v * (b.get(k) ?? 0); na += v * v; });
  b.forEach((v) => (nb += v * v));
  return na && nb ? dot / Math.sqrt(na * nb) : 0;
}

/**
 * 0–1 similarity of two progressions (key-independent, via Roman numerals),
 * or null when either side has no usable chord data — missing is never a mismatch.
 */
export function chordSimilarity(a?: ChordInfo, b?: ChordInfo): number | null {
  if (a?.status !== "found" || b?.status !== "found") return null;
  const uni = bagCos(bag(a.numerals), bag(b.numerals));
  const pairs = (n: string[]) => n.slice(1).map((x, i) => `${n[i]}>${x}`);
  const bi = bagCos(bag(pairs(a.numerals)), bag(pairs(b.numerals)));
  const pattern = a.pattern && a.pattern === b.pattern ? 0.15 : 0;
  return Math.min(1, 0.45 * uni + 0.4 * bi + (a.mode === b.mode ? 0.05 : 0) + pattern);
}
