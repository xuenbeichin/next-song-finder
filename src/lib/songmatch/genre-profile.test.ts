import { describe, expect, it } from "vitest";
import { genreSimilarity } from "./genre-profile";
import type { Track } from "./types";

const mk = (p: Partial<Track>): Track => ({ id: "1", title: "t", artist: "a", artistId: "1", genres: [], popularity: 50, links: {}, ...p });
const tag = (...n: string[]) => n.map((name) => ({ name, count: 3 }));

describe("genre similarity", () => {
  it("a shared broad label alone is never a full match", () => {
    const [s] = genreSimilarity(mk({ genres: ["Pop"] }), mk({ genres: ["Pop"] }));
    expect(s).toBeLessThanOrEqual(50);
  });
  it("shared broad Pop with conflicting specific styles stays low", () => {
    const a = mk({ genres: ["Pop"], style: { recording: [], artist: tag("indie pop", "singer-songwriter", "folk pop") } });
    const b = mk({ genres: ["Pop"], style: { recording: [], artist: tag("contemporary r&b", "pop soul", "adult contemporary") } });
    expect(genreSimilarity(a, b)[0]!).toBeLessThan(50);
  });
  it("exact shared specific styles beat related ones, which beat unrelated", () => {
    const ref = mk({ genres: ["Pop"], style: { recording: tag("indie pop"), artist: [] } });
    const same = genreSimilarity(ref, mk({ genres: ["Pop"], style: { recording: tag("indie pop"), artist: [] } }))[0]!;
    const related = genreSimilarity(ref, mk({ genres: ["Pop"], style: { recording: tag("folk pop"), artist: [] } }))[0]!;
    const other = genreSimilarity(ref, mk({ genres: ["Pop"], style: { recording: tag("dance-pop"), artist: [] } }))[0];
    expect(same).toBeGreaterThan(related);
    expect(related!).toBeGreaterThan(other!);
  });
  it("non-genre tags are ignored, not guessed", () => {
    const [s] = genreSimilarity(mk({ genres: ["Pop"], style: { recording: tag("female vocals"), artist: [] } }), mk({ genres: ["Pop"] }));
    expect(s).toBeLessThanOrEqual(50);
  });
});

import { displayGenres } from "./genre-profile";
describe("display genres", () => {
  it("shows K-Pop instead of the broad Asian Music label", () => {
    const t = mk({ genres: ["Asian Music"], style: { recording: [], artist: [{ name: "k-pop", count: 5 }, { name: "4th gen k-pop", count: 2 }] } });
    expect(displayGenres(t)).toEqual(["K-Pop"]);
  });
  it("recognises cpop as C-Pop", () => {
    expect(displayGenres(mk({ genres: ["Asian Music"], style: { recording: [{ name: "cpop", count: 3 }], artist: [] } }))).toEqual(["C-Pop"]);
  });
});
