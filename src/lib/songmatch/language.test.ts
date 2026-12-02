import { describe, expect, it } from "vitest";
import { sameLanguage, songLanguage } from "./language";
import type { Recommendation, Track } from "./types";

const t = (id: string, title: string, artist: string, artistId: string, extra: Partial<Track> = {}): Track =>
  ({ id, title, artist, artistId, genres: [], popularity: 50, links: {}, ...extra });
const rec = (track: Track) => ({ track, sameArtist: false }) as unknown as Recommendation;

describe("language matching", () => {
  it("reads the language from the script", () => {
    expect(songLanguage(t("1", "烂片剧情", "LBI利比", "a"))).toBe("chinese");
    expect(songLanguage(t("2", "About You", "The 1975", "b"))).toBe("latin");
  });
  it("keeps only same-language songs by default, plus English-titled songs by Chinese artists", () => {
    const ref = t("r", "Jumping Machine (跳楼机)", "LBI", "lbi");
    const recs = [
      rec(t("1", "烂片剧情", "LBI利比", "lbi2")),
      rec(t("2", "Die For You", "The Weeknd", "w")),
      rec(t("3", "Lose Control", "JJ Lin", "jj")),
      rec(t("4", "江南", "JJ Lin", "jj")),
    ];
    expect(sameLanguage(recs, ref).map((r) => r.track.id)).toEqual(["1", "3", "4"]);
  });
});
