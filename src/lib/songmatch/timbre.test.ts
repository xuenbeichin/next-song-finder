import { describe, expect, it } from "vitest";
import { analyseTimbre, hookWindow } from "./timbre";
describe("acoustic profile", () => {
  it("silence gives no instruments rather than a guess", () => {
    expect(analyseTimbre(new Float32Array(22050 * 5), 22050).status).toBe("unclear");
  });
  it("a sustained low tone reads as bass, not drums", () => {
    const sr = 22050, x = new Float32Array(sr * 5);
    for (let i = 0; i < x.length; i++) x[i] = 0.5 * Math.sin((2 * Math.PI * 60 * i) / sr);
    const r = analyseTimbre(x, sr);
    const names = r.status === "found" ? r.detected.map((d) => d.name) : [];
    expect(names.some((n) => n.startsWith("Bass"))).toBe(true);
    expect(names.some((n) => n.startsWith("Drums"))).toBe(false);
  });
  it("finds the loudest stretch (the chorus) of a clip", () => {
    const energy = [...Array(30).fill(1), ...Array(10).fill(5), ...Array(20).fill(1)];
    expect(hookWindow(energy, 10)).toBe(30);
  });
  it("profiles the chorus more than a quiet intro", () => {
    const sr = 22050, x = new Float32Array(sr * 30);
    // quiet sine intro, then a loud noisy, bright 10-second "chorus"
    let seed = 1; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647) * 2 - 1;
    for (let i = 0; i < x.length; i++) x[i] = i < sr * 20 ? 0.05 * Math.sin((2 * Math.PI * 220 * i) / sr) : 0.6 * rnd();
    const p = analyseTimbre(x, sr).profile!;
    expect(p.spectrum).toHaveLength(5);
    expect(p.lift).toBeGreaterThan(0.5);
    expect(p.tonal).toBeLessThan(0.5);
  });
});
