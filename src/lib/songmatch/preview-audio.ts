/** Browser-only: downloads and decodes a 30s preview once, shared by the chord and sound scans. */
export type Decoded = { mono: Float32Array; sampleRate: number };

const SR = 22050;
const inflight = new Map<string, Promise<Decoded | null>>();

async function decode(url: string): Promise<Decoded | null> {
  const res = await fetch(url);
  if (!res.ok) return null;
  const ctx = new OfflineAudioContext(1, SR, SR);
  const audio = await ctx.decodeAudioData(await res.arrayBuffer());
  const n = audio.numberOfChannels, mono = new Float32Array(audio.length);
  for (let c = 0; c < n; c++) { const d = audio.getChannelData(c); for (let i = 0; i < d.length; i++) mono[i] = mono[i]! + d[i]! / n; }
  return { mono, sampleRate: audio.sampleRate };
}

export function decodePreview(url: string): Promise<Decoded | null> {
  let p = inflight.get(url);
  if (!p) {
    p = decode(url).catch(() => null);
    inflight.set(url, p);
    // keep it briefly so the second scan reuses the same download, then free the memory
    void p.finally(() => setTimeout(() => inflight.delete(url), 20000));
  }
  return p;
}
