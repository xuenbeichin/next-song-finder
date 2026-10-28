import { describe, expect, it } from "vitest";
import { analyseTimbre } from "./timbre";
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
});
