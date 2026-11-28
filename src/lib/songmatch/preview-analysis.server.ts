import { MPEGDecoder } from "mpg123-decoder";
import decoderModule from "./decoder/mpg123.wasm?module";
import { analyseSamples, type ChordInfo } from "./chords";
import { analyseTimbre, type TimbreInfo } from "./timbre";
import type { Track } from "./types";

export const PREVIEW_LIMIT = 3 * 1024 * 1024;
export function allowedPreview(url: string) {
  try {
    const u = new URL(url);
    return u.protocol === "https:" && !u.username && !u.password &&
      (u.hostname === "cdnt-preview.dzcdn.net" || u.hostname.endsWith(".dzcdn.net") ||
       u.hostname.endsWith(".itunes.apple.com") || u.hostname.endsWith(".mzstatic.com"));
  } catch { return false; }
}

async function previewBytes(url: string): Promise<Uint8Array> {
  let next = url;
  for (let redirects = 0; redirects <= 3; redirects++) {
    if (!allowedPreview(next)) throw new Error("Untrusted preview location");
    const res = await fetch(next, { redirect: "manual", signal: AbortSignal.timeout(12000) });
    if (res.status >= 300 && res.status < 400) {
      const location = res.headers.get("location");
      await res.body?.cancel();
      if (!location) throw new Error("Preview redirect missing");
      next = new URL(location, next).href;
      continue;
    }
    if (!res.ok || !res.body) throw new Error("Preview download failed");
    if (Number(res.headers.get("content-length")) > PREVIEW_LIMIT) { await res.body.cancel(); throw new Error("Preview exceeds size limit"); }
    const reader = res.body.getReader();
    const parts: Uint8Array[] = [];
    let size = 0;
    try {
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        size += value.length;
        if (size > PREVIEW_LIMIT) throw new Error("Preview exceeds size limit");
        parts.push(value);
      }
    } finally { await reader.cancel(); }
    const bytes = new Uint8Array(size);
    let at = 0;
    for (const part of parts) { bytes.set(part, at); at += part.length; }
    return bytes;
  }
  throw new Error("Too many preview redirects");
}

/** One deterministic 22.05kHz mono stream for both analysers, at most 30 seconds. */
export function monoSamples(channels: Float32Array[], sampleRate: number): Float32Array {
  const first = channels[0];
  if (!first || !sampleRate) throw new Error("Preview has no audio");
  const n = Math.min(first.length, sampleRate * 30), out = new Float32Array(Math.floor(n * 22050 / sampleRate));
  for (let i = 0; i < out.length; i++) {
    const pos = i * sampleRate / 22050, lo = Math.floor(pos), hi = Math.min(lo + 1, n - 1), f = pos - lo;
    let sample = 0;
    for (const channel of channels) sample += (channel[lo] ?? 0) * (1 - f) + (channel[hi] ?? 0) * f;
    out[i] = sample / channels.length;
  }
  return out;
}

export async function previewAnalysis(t: Track): Promise<{ chords: ChordInfo; timbre: TimbreInfo }> {
  if (!t.previewUrl) return { chords: { status: "unavailable" }, timbre: { status: "unavailable" } };
  const bytes = await previewBytes(t.previewUrl);
  // Inject the build-time module: runtime compilation is forbidden on the published host.
  if (!Object.hasOwn(MPEGDecoder, "module")) Object.defineProperty(MPEGDecoder, "module", { value: decoderModule });
  const decoder = new MPEGDecoder();
  await decoder.ready;
  try {
    const audio = decoder.decode(bytes);
    if (audio.errors.length || audio.samplesDecoded < audio.sampleRate * 2) throw new Error("Preview could not be decoded completely");
    const mono = monoSamples(audio.channelData, audio.sampleRate);
    return { chords: analyseSamples(mono, 22050), timbre: analyseTimbre(mono, 22050) };
  } finally { decoder.free(); }
}