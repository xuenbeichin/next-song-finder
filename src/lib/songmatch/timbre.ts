/**
 * Pure, conservative acoustic-profile estimate from a short audio clip.
 * Only reports broad sound families it can tell apart from spectrum energy;
 * never names a specific instrument it can't distinguish. The named families are display-only; the numeric profile
 * feeds the Musical composition score (texture and instrumentation).
 */
export type TimbreInfo =
  | { status: "found"; detected: { name: string; strength: number }[]; profile?: TimbreProfile }
  | { status: "unclear"; profile?: TimbreProfile }
  | { status: "unavailable"; profile?: undefined };

/** 0–1 sound-texture measures used by the Musical composition score.
 * bpm: tempo estimated from the preview; chroma: share of each of the 12 pitch classes (C…B) heard in the preview,
 * a key/harmony fingerprint that still works when individual chords can't be read cleanly. */
export interface TimbreProfile { bass: number; harmonic: number; bright: number; perc: number; tonal: number; bpm?: number; chroma?: number[];
  /** chorus/hook energy share per band: sub, low, mid, presence, air */
  spectrum?: number[];
  /** 0–1: how much the chorus lifts over the rest of the clip */
  lift?: number }

/** Tempo from onset-energy autocorrelation, favouring the common 80–140 BPM range. undefined when no clear pulse. */
export function estimateTempo(x: Float32Array, sr: number): number | undefined {
  const hop = 512, size = 1024, env: number[] = [];
  let prev = 0;
  for (let s = 0; s + size <= x.length; s += hop) {
    let e = 0;
    for (let i = 0; i < size; i++) e += x[s + i]! * x[s + i]!;
    const l = Math.log(1e-6 + e);
    env.push(Math.max(0, l - prev)); prev = l;
  }
  if (env.length < 200) return undefined;
  const m = env.reduce((a, b) => a + b, 0) / env.length;
  const o = env.map((v) => v - m);
  const fps = sr / hop;
  let best = { bpm: 0, r: -Infinity }, max = -Infinity, sum = 0, n = 0;
  for (let bpm = 60; bpm <= 180; bpm += 0.5) {
    const L = Math.round((fps * 60) / bpm);
    let r = 0;
    for (let i = 0; i + L < o.length; i++) r += o[i]! * o[i + L]!;
    r /= o.length - L;
    const w = Math.exp(-0.5 * (Math.log2(bpm / 110) / 0.9) ** 2);
    max = Math.max(max, r); sum += r; n++;
    if (r * w > best.r) best = { bpm, r: r * w };
  }
  if (max <= 0 || (best.r - sum / n) / max < 0.3) return undefined;
  return best.bpm;
}

/** Average 12-pitch-class energy share over the clip (65 Hz–2.1 kHz). */
export function pitchProfile(x: Float32Array, sr: number, size = 4096, hop = 2048): number[] | undefined {
  const re = new Float64Array(size), im = new Float64Array(size);
  const tot = new Array(12).fill(0);
  const pcs: number[] = [];
  for (let k = 0; k < size / 2; k++) {
    const f = (k * sr) / size;
    pcs.push(f < 65 || f > 2100 ? -1 : ((Math.round(12 * Math.log2(f / 440)) + 9) % 12 + 12) % 12);
  }
  let frames = 0;
  for (let s = 0; s + size <= x.length; s += hop) {
    for (let i = 0; i < size; i++) { re[i] = x[s + i]! * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / size)); im[i] = 0; }
    fft(re, im);
    const c = new Array(12).fill(0);
    for (let k = 1; k < size / 2; k++) { const p = pcs[k]!; if (p >= 0) c[p] += Math.sqrt(Math.hypot(re[k]!, im[k]!)); }
    const cs = c.reduce((a, b) => a + b, 0);
    if (cs > 0) { c.forEach((v, i) => (tot[i] += v / cs)); frames++; }
  }
  if (frames < 20) return undefined;
  const s = tot.reduce((a, b) => a + b, 0);
  return tot.map((v) => Math.round((v / s) * 1000) / 1000);
}

/** Pearson correlation of two pitch profiles mapped to 0–1 (same key & harmony ≈ 1). */
export function pitchSimilarity(a: number[], b: number[]): number {
  const ma = a.reduce((s, v) => s + v, 0) / 12, mb = b.reduce((s, v) => s + v, 0) / 12;
  let n = 0, x = 0, y = 0;
  a.forEach((v, i) => { const p = v - ma, q = b[i]! - mb; n += p * q; x += p * p; y += q * q; });
  const r = n / (Math.sqrt(x * y) || 1);
  return Math.max(0, Math.min(1, r));
}

function fft(re: Float64Array, im: Float64Array) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) { [re[i], re[j]] = [re[j]!, re[i]!]; [im[i], im[j]] = [im[j]!, im[i]!]; }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const a = (-2 * Math.PI) / len, wr = Math.cos(a), wi = Math.sin(a);
    for (let i = 0; i < n; i += len) {
      let cr = 1, ci = 0;
      for (let k = 0; k < len / 2; k++) {
        const u = i + k, v = u + len / 2;
        const tr = re[v]! * cr - im[v]! * ci, ti = re[v]! * ci + im[v]! * cr;
        re[v] = re[u]! - tr; im[v] = im[u]! - ti; re[u] = re[u]! + tr; im[u] = im[u]! + ti;
        const nr = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = nr;
      }
    }
  }
}

const BANDS = { sub: [30, 120], low: [120, 300], mid: [300, 2000], presence: [2000, 5000], air: [5000, 10000] } as const;
type Band = keyof typeof BANDS;

/** Frame-level measurements of a clip, so the loudest stretch (usually the chorus/hook) can be profiled on its own. */
interface Frames { e: Record<Band, number>[]; flat: number[]; flux: number[] }

function measure(samples: Float32Array, sr: number, size: number, hop: number): Frames {
  const e: Record<Band, number>[] = [], flat: number[] = [], flux: number[] = [];
  const re = new Float64Array(size), im = new Float64Array(size);
  let prevMag: Float64Array | null = null;
  for (let s = 0; s + size <= samples.length; s += hop) {
    for (let i = 0; i < size; i++) { re[i] = samples[s + i]! * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / size)); im[i] = 0; }
    fft(re, im);
    const mag = new Float64Array(size / 2);
    const fe: Record<Band, number> = { sub: 0, low: 0, mid: 0, presence: 0, air: 0 };
    let logSum = 0, linSum = 0, cnt = 0;
    for (let k = 1; k < size / 2; k++) {
      const m = Math.hypot(re[k]!, im[k]!); mag[k] = m;
      const f = (k * sr) / size;
      for (const b of Object.keys(BANDS) as Band[]) if (f >= BANDS[b][0] && f < BANDS[b][1]) fe[b] += m * m;
      if (f > 200 && f < 5000) { logSum += Math.log(m + 1e-9); linSum += m; cnt++; }
    }
    // high-band spectral flux = percussive onsets
    let fl = 0;
    if (prevMag) for (let k = Math.floor((2000 * size) / sr); k < size / 2; k++) fl += Math.max(0, mag[k]! - prevMag[k]!);
    flux.push(fl);
    prevMag = mag;
    e.push(fe);
    flat.push(cnt ? Math.exp(logSum / cnt) / (linSum / cnt + 1e-9) : 1);
  }
  return { e, flat, flux };
}

const clamp = (x: number) => Math.max(0, Math.min(1, x));
const frameEnergy = (e: Record<Band, number>) => e.sub + e.low + e.mid + e.presence + e.air;

/** Broad sound families for frames [a, b). null when the stretch is silent. */
function familiesOf(f: Frames, a: number, b: number, sr: number, hop: number) {
  const e = f.e.slice(a, b), flux = f.flux.slice(a + 1, b), flat = f.flat.slice(a, b);
  const total = e.reduce((s, x) => s + frameEnergy(x), 0);
  if (total < 1e-3 || flux.length < 10) return null;
  const share = (band: Band) => e.reduce((s, x) => s + x[band], 0) / total;
  const mean = flux.reduce((s, x) => s + x, 0) / flux.length;
  const sd = Math.sqrt(flux.reduce((s, x) => s + (x - mean) ** 2, 0) / flux.length);
  const peaks = flux.filter((x) => x > mean + 1.5 * sd).length / (flux.length * hop / sr); // onsets per second
  const tonal = 1 - flat.reduce((s, x) => s + x, 0) / flat.length; // 0 noisy … 1 pitched
  const hi = share("presence") + share("air");
  return {
    perc: hi > 0.03 && sd > mean * 0.5 ? clamp((peaks - 0.8) / 2.5) : 0,
    bass: clamp((share("sub") + share("low") * 0.5 - 0.15) / 0.35),
    harmonic: clamp((tonal - 0.55) / 0.35) * clamp(share("mid") / 0.3),
    bright: clamp((hi - 0.08) / 0.2),
    tonal: clamp(tonal),
    spectrum: (Object.keys(BANDS) as Band[]).map(share),
  };
}

/** Start frame of the loudest ~10-second stretch: in a 30s preview that is almost always the chorus/hook. */
export function hookWindow(energy: number[], len: number): number {
  if (energy.length <= len) return 0;
  let sum = energy.slice(0, len).reduce((a, b) => a + b, 0), best = sum, at = 0;
  for (let i = len; i < energy.length; i++) {
    sum += energy[i]! - energy[i - len]!;
    if (sum > best) { best = sum; at = i - len + 1; }
  }
  return at;
}

/** Hook (chorus) arrangement counts 65%, the rest of the clip 35%. */
const HOOK_SHARE = 0.65;

export function analyseTimbre(samples: Float32Array, sr: number, size = 2048, hop = 1024): TimbreInfo {
  const f = measure(samples, sr, size, hop);
  if (f.e.length < 20) return { status: "unclear" };
  const whole = familiesOf(f, 0, f.e.length, sr, hop);
  if (!whole) return { status: "unclear" };
  const energy = f.e.map(frameEnergy);
  const len = Math.min(f.e.length, Math.round((10 * sr) / hop));
  const at = hookWindow(energy, len);
  const hook = familiesOf(f, at, at + len, sr, hop) ?? whole;
  const mix = (k: "perc" | "bass" | "harmonic" | "bright" | "tonal") => HOOK_SHARE * hook[k] + (1 - HOOK_SHARE) * whole[k];
  const r2 = (x: number) => Math.round(x * 100) / 100;
  const mean = energy.reduce((a, b) => a + b, 0) / energy.length;
  const hookMean = energy.slice(at, at + len).reduce((a, b) => a + b, 0) / len;
  // how much the chorus lifts over the rest of the clip (0 flat … 1 big build/drop)
  const lift = clamp(Math.log2(hookMean / (mean || 1e-9) + 1e-9) / 1.5);
  const profile: TimbreProfile = { bass: r2(mix("bass")), harmonic: r2(mix("harmonic")), bright: r2(mix("bright")),
    perc: r2(mix("perc")), tonal: r2(mix("tonal")), spectrum: hook.spectrum.map((x) => Math.round(x * 1000) / 1000), lift: r2(lift) };
  const detected: { name: string; strength: number }[] = [];
  if (profile.perc > 0.3) detected.push({ name: "Drums / percussion", strength: profile.perc });
  if (profile.bass > 0.3) detected.push({ name: "Bass (low-end instrument)", strength: profile.bass });
  if (profile.harmonic > 0.3) detected.push({ name: "Sustained harmonic instruments (keys, guitar or strings)", strength: profile.harmonic });
  if (profile.bright > 0.4) detected.push({ name: "Bright high-frequency layer (cymbals, distorted guitar or synth)", strength: profile.bright });
  const tempo = estimateTempo(samples, sr);
  if (tempo) profile.bpm = tempo;
  // harmony fingerprint from the hook, where the main progression repeats
  const chroma = pitchProfile(samples.subarray(at * hop, (at + len) * hop + size), sr) ?? pitchProfile(samples, sr);
  if (chroma) profile.chroma = chroma;
  if (!detected.length) return { status: "unclear", profile };
  return { status: "found", profile, detected: detected.sort((a, b) => b.strength - a.strength) };
}
