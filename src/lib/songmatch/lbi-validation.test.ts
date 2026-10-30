import { describe, expect, it } from "vitest";
import pools from "./fixtures/lbi-pools.json";
import { recommend } from "./similarity";
import { DEFAULT_WEIGHTS } from "./store";
import type { Track } from "./types";

/**
 * Validation case on real captured data (catalog details + the saved lyric, style and preview analysis):
 * "烂片剧情" and "Jumping Machine (跳楼机)" — same singer, listed under two catalog profiles (LBI利比 / LBI) —
 * should rank among each other's strongest matches when both songs are fully analysed.
 * Refresh the fixture by re-capturing both match lists if the analysers change.
 */
const JUMPING = "3185623211";
const LANPIAN = "3261975171";
type Pool = { ref: Track; candidates: Track[] };
const data = pools as unknown as Record<string, Pool>;

function rankOf(refId: string, targetId: string) {
  const { ref, candidates } = data[refId]!;
  const ranked = recommend(ref, candidates, DEFAULT_WEIGHTS).sort((a, b) => b.overall - a.overall);
  return { rank: ranked.findIndex((r) => r.track.id === targetId) + 1, of: ranked.length, rec: ranked.find((r) => r.track.id === targetId) };
}

describe("validation: 烂片剧情 ↔ Jumping Machine (跳楼机)", () => {
  it("both songs have the data needed to compare them", () => {
    for (const id of [JUMPING, LANPIAN]) {
      const ref = data[id]!.ref;
      expect(ref.lyrics?.status).toBe("found");
      expect(ref.chords).toBeDefined();
      expect(ref.timbre).toBeDefined();
    }
  });
  it("each song is in the other's candidate list (other catalog profile of the same singer)", () => {
    expect(data[JUMPING]!.candidates.some((t) => t.id === LANPIAN)).toBe(true);
    expect(data[LANPIAN]!.candidates.some((t) => t.id === JUMPING)).toBe(true);
  });
  it("烂片剧情 is a top-10 match for Jumping Machine", () => {
    const r = rankOf(JUMPING, LANPIAN);
    expect(r.rank).toBeGreaterThan(0);
    expect(r.rank).toBeLessThanOrEqual(10);
  });
  it("Jumping Machine is a top-10 match for 烂片剧情", () => {
    const r = rankOf(LANPIAN, JUMPING);
    expect(r.rank).toBeGreaterThan(0);
    expect(r.rank).toBeLessThanOrEqual(10);
  });
  it("they are compared on every category, with a shared theme", () => {
    const r = rankOf(JUMPING, LANPIAN).rec!;
    expect(r.known).toEqual({ theme: true, genre: true, composition: true });
    expect(r.scores.theme).toBeGreaterThanOrEqual(50);
  });
});
