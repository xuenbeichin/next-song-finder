import { describe, expect, it } from "vitest";
import { CATALOG, DEMO_REFERENCE_ID } from "./catalog";
import { applyFilters, categoryBreakdown, popularityTier, recommend, weightedScore } from "./similarity";
import { DEFAULT_FILTERS, DEFAULT_WEIGHTS } from "./store";

const scores = { theme: 100, genre: 0, composition: 0 };
const byId = (id: string) => CATALOG.find((t) => t.id === id)!;
const ref = byId(DEMO_REFERENCE_ID);
const wish = byId("pink-floyd-wish-you-were-here");

describe("similarity", () => {
  it("weights the overall score by chosen priorities", () => {
    expect(weightedScore(scores, { theme: 100, genre: 0, composition: 0 })).toBe(100);
    expect(weightedScore(scores, { theme: 50, genre: 50, composition: 0 })).toBe(50);
  });
  it("uses equal weights when all priorities are off", () => {
    expect(weightedScore(scores, { theme: 0, genre: 0, composition: 0 })).toBe(33);
  });
  it("So Far Away shares more theme with Wish You Were Here than Let Down", () => {
    const sfa = categoryBreakdown(wish, byId("avenged-sevenfold-so-far-away")).scores.theme;
    const letDown = categoryBreakdown(wish, byId("radiohead-let-down")).scores.theme;
    expect(sfa).toBeGreaterThan(letDown);
  });
  it("never labels sample details as verified", () => {
    const recs = recommend(wish, CATALOG, DEFAULT_WEIGHTS);
    expect(recs.flatMap((r) => Object.values(r.details)).some((d) => d.confidence === "verified")).toBe(false);
  });
  it("genre filter works independently of genre score", () => {
    const recs = applyFilters(recommend(ref, CATALOG, DEFAULT_WEIGHTS), { ...DEFAULT_FILTERS, genres: ["Metal"] }, ref);
    expect(recs.length).toBeGreaterThan(0);
    expect(recs.every((r) => r.track.genres.includes("Metal"))).toBe(true);
  });
  it("fictional artists get no listening links", () => {
    expect(CATALOG.filter((t) => t.fictional).every((t) => !t.links)).toBe(true);
  });
  it("exclude reference artist removes Joji tracks", () => {
    const recs = applyFilters(recommend(ref, CATALOG, DEFAULT_WEIGHTS), { ...DEFAULT_FILTERS, artistMode: "exclude-ref" }, ref);
    expect(recs.some((r) => r.track.artist === "Joji")).toBe(false);
  });
  it("popularity tiers", () => {
    expect(popularityTier(20)).toBe("Underground");
    expect(popularityTier(80)).toBe("Mainstream");
  });
});
