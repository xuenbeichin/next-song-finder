import { describe, expect, it } from "vitest";
import { listenWhen } from "./listen-when";
import type { Track } from "./types";

const mk = (id: string, themes: string[], valence: number): Track => ({ id, title: "t", artist: "a", artistId: "1", genres: [], popularity: 50, links: {}, lyrics: { status: "found", themes, valence, cues: {} } });

describe("listen when", () => {
  it("avoids repeats while fresh lines remain", () => {
    const used = new Set<string>();
    const lines = Array.from({ length: 4 }, (_, i) => listenWhen(mk(String(i), ["Heartbreak"], -0.5), used));
    expect(new Set(lines).size).toBe(4);
  });
  it("every song gets a line, even in long lists", () => {
    const used = new Set<string>();
    const lines = Array.from({ length: 50 }, (_, i) => listenWhen(mk(String(i), ["Heartbreak"], -0.5), used));
    expect(lines.every((l) => l.startsWith("Listen when"))).toBe(true);
  });
  it("songs without lyrics still get a line", () => {
    expect(listenWhen({ ...mk("1", [], 0), lyrics: { status: "missing" }, bpm: 70 })).toMatch(/^Listen when/);
  });
});
