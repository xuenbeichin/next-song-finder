import { describe, expect, it } from "vitest";
import { applyFilters, categoryBreakdown, recommend, weightedScore, grooveScore } from "./similarity";
import { DEFAULT_FILTERS, DEFAULT_WEIGHTS } from "./store";
import type { Track } from "./types";

// Test fixtures only — the app itself reads from the live catalog.
const mk = (p: Partial<Track>): Track => ({ id: "1", title: "t", artist: "a", artistId: "10", genres: [], popularity: 50, links: {}, ...p });
const ref = mk({ id: "1", artistId: "10", genres: ["Alternative", "Rock"], bpm: 120, gain: -8, durationSec: 240 });

describe("similarity", () => {
  it("a different instrument mix scores lower on composition than the same mix", () => {
    const prof = (harmonic: number, perc: number) => ({ status: "found" as const, profile: { bass: 0.9, harmonic, bright: 0, perc, tonal: 0.55 }, detected: [] });
    const r = mk({ id: "1", timbre: prof(0, 0.4) });
    const same = categoryBreakdown(r, mk({ id: "2", timbre: prof(0, 0.4) })).scores.composition;
    const keysNoDrums = categoryBreakdown(r, mk({ id: "3", timbre: prof(0.5, 0) })).scores.composition;
    expect(same).toBeGreaterThan(keysNoDrums + 20);
  });
  it("weights the overall score by chosen priorities", () => {
    const s = { theme: 100, genre: 0, composition: 0 };
    expect(weightedScore(s, { theme: 100, genre: 0, composition: 0 })).toBe(100);
    expect(weightedScore(s, { theme: 50, genre: 50, composition: 0 })).toBe(50);
    expect(weightedScore(s, { theme: 0, genre: 0, composition: 0 })).toBe(33);
  });
  it("genre labels are metadata", () => {
    const d = categoryBreakdown(ref, mk({ id: "2", artistId: "10", relatedRank: -1, genres: ["Rock"] })).details;
    expect(d.genre.confidence).toBe("metadata");
  });
  it("unknown sound details are left out instead of being invented", () => {
    expect(categoryBreakdown(ref, mk({ id: "2" })).known.composition).toBe(false);
  });
  it("exclude-ref removes the original artist", () => {
    const recs = recommend(ref, [mk({ id: "2", artistId: "10", relatedRank: -1 }), mk({ id: "3", artistId: "11", relatedRank: 0 })], DEFAULT_WEIGHTS);
    const out = applyFilters(recs, { ...DEFAULT_FILTERS, artistMode: "exclude-ref" }, ref);
    expect(out.map((r) => r.track.id)).toEqual(["3"]);
  });
  it("theme is left out (not a mismatch) when either song has no lyrics", () => {
    const withLyrics = { status: "found" as const, themes: ["Heartbreak"], valence: -0.5, cues: {} };
    expect(categoryBreakdown({ ...ref, lyrics: withLyrics }, mk({ id: "2", lyrics: { status: "missing" } })).known.theme).toBe(false);
  });
  it("shared lyrical themes and mood score higher than different ones", () => {
    const r = { ...ref, lyrics: { status: "found" as const, themes: ["Heartbreak", "Loneliness"], valence: -0.6, cues: {} } };
    const same = categoryBreakdown(r, mk({ id: "2", lyrics: { status: "found", themes: ["Heartbreak"], valence: -0.5, cues: {} } })).scores.theme;
    const diff = categoryBreakdown(r, mk({ id: "3", lyrics: { status: "found", themes: ["Party & nightlife"], valence: 0.8, cues: {} } })).scores.theme;
    expect(same).toBeGreaterThan(diff);
  });
  it("similarity is song-based: same artist alone doesn't raise the score", () => {
    const a = recommend(ref, [mk({ id: "2", artistId: "10", relatedRank: -1 })], DEFAULT_WEIGHTS)[0]!;
    const b = recommend(ref, [mk({ id: "3", artistId: "99" })], DEFAULT_WEIGHTS)[0]!;
    expect(a.overall).toBe(b.overall);
  });
});

describe("calibrated musical composition", () => {
  const prof = (bass: number, harmonic: number) => ({ status: "found" as const, detected: [], profile: { bass, harmonic, bright: 0.4, perc: 0.5, tonal: 0.6 } });
  it("treats tempos within 15 BPM as the same groove", () => {
    expect(grooveScore(90, 94)).toBe(1);
    expect(grooveScore(90, 102)).toBe(0.85);
    expect(grooveScore(90, 115)).toBe(0.5);
    expect(grooveScore(80, 160)).toBe(1);
  });
  it("matching texture outweighs a large loudness gap", () => {
    const r = mk({ id: "r", bpm: 100, gain: -4, timbre: prof(0.8, 0.7) });
    const quietSameSound = mk({ id: "a", bpm: 100, gain: -14, timbre: prof(0.8, 0.7) });
    const loudDifferent = mk({ id: "b", bpm: 100, gain: -4, timbre: prof(0.1, 0.1) });
    expect(categoryBreakdown(r, quietSameSound).scores.composition).toBeGreaterThan(categoryBreakdown(r, loudDifferent).scores.composition);
  });
});
