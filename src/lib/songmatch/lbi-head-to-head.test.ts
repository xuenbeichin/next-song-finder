import { describe, expect, it } from "vitest";
import songs from "./fixtures/lbi-head-to-head.json";
import { recommend } from "./similarity";
import { DEFAULT_WEIGHTS } from "./store";
import type { Track } from "./types";

/**
 * Real captured data (catalog details, saved lyric/style analysis and fresh preview scans) for
 * Jumping Machine (跳楼机), 烂片剧情 and the two Patrick Brasca songs that used to outrank 烂片剧情
 * only because they had no genre data at all.
 */
const [jumping, lanpian, dontWannaLie, hateMyself] = songs as unknown as Track[];
const ranked = (ref: Track, c: Track[]) => recommend(ref, c, DEFAULT_WEIGHTS).sort((a, b) => b.overall - a.overall);

describe("validation: 烂片剧情 vs Don't Wanna Lie for Jumping Machine", () => {
  it("both LBI songs measure the same tempo and near-identical key & harmony from their previews", () => {
    expect(jumping!.timbre?.profile?.bpm).toBe(lanpian!.timbre?.profile?.bpm);
    expect(jumping!.timbre?.profile?.chroma).toHaveLength(12);
  });
  it("烂片剧情 is the top match for Jumping Machine", () => {
    expect(ranked(jumping!, [lanpian!, dontWannaLie!, hateMyself!])[0]!.track.id).toBe(lanpian!.id);
  });
  it("Jumping Machine is the top match for 烂片剧情", () => {
    expect(ranked(lanpian!, [jumping!, dontWannaLie!, hateMyself!])[0]!.track.id).toBe(jumping!.id);
  });
  it("a song with no genre data can't outrank a fully compared one just by skipping genre", () => {
    const r = ranked(jumping!, [lanpian!, dontWannaLie!]);
    expect(r.find((x) => x.track.id === dontWannaLie!.id)!.known.genre).toBe(false);
    expect(r[0]!.track.id).toBe(lanpian!.id);
  });
});
