import { describe, expect, it } from "vitest";
import { CATALOG, DEMO_REFERENCE_ID } from "./catalog";
import { applyFilters, popularityTier, recommend, weightedScore } from "./similarity";
import { DEFAULT_FILTERS, DEFAULT_WEIGHTS } from "./store";

const scores = { vocals: 100, instrumentation: 0, genre: 0, mood: 0, tempo: 0, production: 0 };
const ref = CATALOG.find((t) => t.id === DEMO_REFERENCE_ID)!;

describe("similarity", () => {
  it("weights the overall score by chosen priorities", () => {
    expect(weightedScore(scores, { ...DEFAULT_WEIGHTS, vocals: 100, instrumentation: 0, genre: 0, mood: 0, tempo: 0, production: 0 })).toBe(100);
    expect(weightedScore(scores, { vocals: 50, instrumentation: 50, genre: 0, mood: 0, tempo: 0, production: 0 })).toBe(50);
  });
  it("uses equal weights when all priorities are off", () => {
    expect(weightedScore(scores, { vocals: 0, instrumentation: 0, genre: 0, mood: 0, tempo: 0, production: 0 })).toBe(17);
  });
  it("exclude reference artist removes Joji tracks", () => {
    const recs = applyFilters(recommend(ref, CATALOG, DEFAULT_WEIGHTS), { ...DEFAULT_FILTERS, artistMode: "exclude-ref" }, ref);
    expect(recs.some((r) => r.track.artist === "Joji")).toBe(false);
  });
  it("popularity tiers", () => {
    expect(popularityTier(20)).toBe("Underground");
    expect(popularityTier(50)).toBe("Emerging");
    expect(popularityTier(80)).toBe("Mainstream");
  });
});
