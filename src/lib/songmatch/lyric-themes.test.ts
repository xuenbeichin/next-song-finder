import { describe, expect, it } from "vitest";
import { readLyrics } from "./lyric-themes";

describe("readLyrics", () => {
  it("finds heartbreak and a dark mood in sad lyrics", () => {
    const r = readLyrics("I cry alone, you left me broken. Tears and pain, goodbye. I miss you, it hurts, I'm lonely and empty and cold");
    expect(r.themes).toContain("Heartbreak");
    expect(r.valence).toBeLessThan(0);
  });
  it("finds party themes and a bright mood in upbeat lyrics", () => {
    const r = readLyrics("Tonight we party, dance in the club, happy and free, smile and laugh, shots on the floor, the dj turn up, weekend fun");
    expect(r.themes).toContain("Party & nightlife");
    expect(r.valence).toBeGreaterThan(0);
  });
});
