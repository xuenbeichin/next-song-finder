import { describe, expect, it } from "vitest";
import { applyFilters, categoryBreakdown, recommend, weightedScore } from "./similarity";
import { DEFAULT_FILTERS, DEFAULT_WEIGHTS } from "./store";
import type { Track } from "./types";

// Test fixtures only — the app itself reads from the live catalog.
const mk = (p: Partial<Track>): Track => ({ id: "1", title: "t", artist: "a", artistId: "10", genres: [], popularity: 50, links: {}, ...p });
const ref = mk({ id: "1", artistId: "10", genres: ["Alternative", "Rock"], bpm: 120, gain: -8, durationSec: 240 });

describe("similarity", () => {
  it("weights the overall score by chosen priorities", () => {
    const s = { listeners: 100, genre: 0, theme: 0, composition: 0 };
    expect(weightedScore(s, { listeners: 100, genre: 0, theme: 0, composition: 0 })).toBe(100);
    expect(weightedScore(s, { listeners: 50, genre: 50, theme: 0, composition: 0 })).toBe(50);
    expect(weightedScore(s, { listeners: 0, genre: 0, theme: 0, composition: 0 })).toBe(25);
  });
  it("closer related artists score higher on listener overlap", () => {
    const a = categoryBreakdown(ref, mk({ id: "2", relatedRank: 0 })).scores.listeners;
    const b = categoryBreakdown(ref, mk({ id: "3", relatedRank: 8 })).scores.listeners;
    expect(a).toBeGreaterThan(b);
  });
  it("same artist is verified, genre labels are metadata", () => {
    const d = categoryBreakdown(ref, mk({ id: "2", artistId: "10", relatedRank: -1, genres: ["Rock"] })).details;
    expect(d.listeners.confidence).toBe("verified");
    expect(d.genre.confidence).toBe("metadata");
  });
  it("unknown sound details score 0 instead of being invented", () => {
    expect(categoryBreakdown(ref, mk({ id: "2" })).scores.composition).toBe(0);
  });
  it("exclude-ref removes the original artist", () => {
    const recs = recommend(ref, [mk({ id: "2", artistId: "10", relatedRank: -1 }), mk({ id: "3", artistId: "11", relatedRank: 0 })], DEFAULT_WEIGHTS);
    const out = applyFilters(recs, { ...DEFAULT_FILTERS, artistMode: "exclude-ref" }, ref);
    expect(out.map((r) => r.track.id)).toEqual(["3"]);
  });
  it("theme is unknown (0) when either song has no lyrics", () => {
    const withLyrics = { status: "found" as const, themes: ["Heartbreak"], valence: -0.5, cues: {} };
    expect(categoryBreakdown({ ...ref, lyrics: withLyrics }, mk({ id: "2", lyrics: { status: "missing" } })).scores.theme).toBe(0);
  });
  it("shared lyrical themes and mood score higher than different ones", () => {
    const r = { ...ref, lyrics: { status: "found" as const, themes: ["Heartbreak", "Loneliness"], valence: -0.6, cues: {} } };
    const same = categoryBreakdown(r, mk({ id: "2", lyrics: { status: "found", themes: ["Heartbreak"], valence: -0.5, cues: {} } })).scores.theme;
    const diff = categoryBreakdown(r, mk({ id: "3", lyrics: { status: "found", themes: ["Party & nightlife"], valence: 0.8, cues: {} } })).scores.theme;
    expect(same).toBeGreaterThan(diff);
  });
});
