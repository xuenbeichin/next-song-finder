import { describe, expect, it } from "vitest";
import { analyseSamples, chordSimilarity, findPattern, numeral, type ChordInfo } from "./chords";
import { categoryBreakdown } from "./similarity";
import type { Track } from "./types";

const found = (numerals: string[], mode: "major" | "minor" = "major"): ChordInfo => ({ status: "found", key: "C major", mode, chords: numerals, numerals, pattern: findPattern(numerals), clarity: 0.8 });
const track = (id: string, chords?: ChordInfo): Track => ({ id, title: id, artist: "a", artistId: id, genres: ["Rock"], popularity: 50, links: {}, bpm: 100, chords });

describe("chords", () => {
  it("missing chord data is not a mismatch", () => {
    expect(chordSimilarity(found(["I", "V"]), { status: "unclear" })).toBeNull();
    expect(chordSimilarity(undefined, found(["I", "V"]))).toBeNull();
    const a = categoryBreakdown(track("r"), track("t"));
    const b = categoryBreakdown(track("r", found(["I", "V", "vi", "IV"])), track("t", { status: "unclear" }));
    expect(b.scores.composition).toBe(a.scores.composition);
  });
  it("same progression in different keys matches fully", () => {
    expect(chordSimilarity(found(["I", "V", "vi", "IV"]), found(["I", "V", "vi", "IV"]))).toBe(1);
  });
  it("labels known loops in any rotation", () => {
    expect(findPattern(["vi", "IV", "I", "V"])).toBe("Pop-punk / Axis progression");
    expect(findPattern(["I", "bII"])).toBeNull();
  });
  it("writes minor chords in lowercase numerals", () => {
    expect(numeral(9, true)).toBe("vi");
    expect(numeral(10, false)).toBe("bVII");
  });
  it("detects C–G–Am–F from synthesized triads", () => {
    const sr = 22050, freqs = [[261.6, 329.6, 392], [196, 246.9, 293.7], [220, 261.6, 329.6], [174.6, 220, 261.6]];
    const s = new Float32Array(sr * 16);
    for (let i = 0; i < s.length; i++) { const f = freqs[Math.floor(i / (sr * 2)) % 4]!; s[i] = f.reduce((a, x) => a + Math.sin((2 * Math.PI * x * i) / sr), 0) / 3; }
    const r = analyseSamples(s, sr);
    expect(r.status).toBe("found");
    if (r.status === "found") expect(r.chords.slice(0, 4)).toEqual(["C", "G", "Am", "F"]);
  });
});
