import type { Track } from "./types";

/**
 * Synthesizes a 30-second placeholder clip (WAV) from a track's sample
 * descriptors. It is NOT the song — it only lets the player be demoed.
 */
export function synthesizeDemoTone(track: Track, seconds = 30): Blob {
  const rate = 16000;
  const n = rate * seconds;
  const buf = new ArrayBuffer(44 + n * 2);
  const v = new DataView(buf);
  const str = (o: number, s: string) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); };
  str(0, "RIFF"); v.setUint32(4, 36 + n * 2, true); str(8, "WAVE"); str(12, "fmt ");
  v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, rate, true); v.setUint32(28, rate * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true);
  str(36, "data"); v.setUint32(40, n * 2, true);

  const root = 110 * 2 ** ((track.hues[0] % 12) / 12);
  const minor = (track.features.mood[0] ?? 0) > 0.6;
  const steps = [0, minor ? 3 : 4, 7, 12];
  const beat = 60 / Math.max(50, Math.min(140, track.features.bpm));
  for (let i = 0; i < n; i++) {
    const time = i / rate;
    const k = Math.floor(time / beat);
    const local = time - k * beat;
    const f = root * 2 * 2 ** ((steps[k % 4] ?? 0) / 12);
    const pluck = Math.exp(-local * 3) * (Math.sin(2 * Math.PI * f * time) + 0.3 * Math.sin(4 * Math.PI * f * time));
    const pad = 0.25 * (Math.sin(2 * Math.PI * root * time) + Math.sin(2 * Math.PI * root * 2 ** (steps[2]! / 12) * time));
    const fade = Math.min(1, time / 1.5, (seconds - time) / 2);
    v.setInt16(44 + i * 2, Math.max(-1, Math.min(1, (pluck * 0.35 + pad * 0.3) * fade)) * 32767 * 0.6, true);
  }
  return new Blob([buf], { type: "audio/wav" });
}
