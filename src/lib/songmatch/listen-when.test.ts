import { describe, expect, it } from "vitest";
import { listenWhen } from "./listen-when";
import type { Track } from "./types";

const mk = (id: string, themes: string[], valence: number): Track => ({ id, title: "t", artist: "a", artistId: "1", genres: [], popularity: 50, links: {}, lyrics: { status: "found", themes, valence, cues: {} } });

describe("listen when", () => {
  it("never repeats a line within one list", () => {
    const used = new Set<string>();
    const lines = Array.from({ length: 8 }, (_, i) => listenWhen(mk(String(i), ["Heartbreak"], -0.5), used));
    const real = lines.filter(Boolean);
    expect(new Set(real).size).toBe(real.length);
  });
  it("gives no line when lyrics are missing", () => {
    expect(listenWhen({ ...mk("1", [], 0), lyrics: { status: "missing" } })).toBeNull();
  });
});
