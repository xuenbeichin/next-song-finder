import { describe, expect, it } from "vitest";
import { checksComplete, discoveryKey, featureInput, featureVectors, reusableChecks } from "./discovery";
import { applyFilters, recommend } from "./similarity";
import { DEFAULT_FILTERS, DEFAULT_WEIGHTS } from "./store";
import type { Track } from "./types";

const track = (id: string): Track => ({ id, title: "Song", artist: "Artist", artistId: "1", genres: ["Pop"], popularity: 50, links: {},
  lyrics: { status: "found", themes: ["Heartbreak"], valence: -0.5, cues: {} },
  chords: { status: "unclear" }, timbre: { status: "unclear", profile: { bass: 0.5, harmonic: 0.8, bright: 0.2, perc: 0.4, tonal: 0.8, bpm: 90, chroma: Array.from({ length: 12 }, () => 1 / 12) } },
});
const done = { details: true, lyrics: true, style: true, sound: true };

describe("shared discovery", () => {
  it("normalizes genre order and duplicates to one shared request", () => {
    expect(discoveryKey("3631973792", ["Rock", "Pop", "Pop"])).toBe(discoveryKey("3631973792", ["Pop", "Rock"]));
  });
  it("does not let incomplete or failed checks into a snapshot", () => {
    expect(checksComplete(done)).toBe(true);
    for (const check of ["details", "lyrics", "style", "sound"] as const) expect(checksComplete({ ...done, [check]: false })).toBe(false);
  });
  it("reuses every feature for unchanged inputs and expiring URL parameters", () => {
    const before = { ...track("1"), previewUrl: "https://cdnt-preview.dzcdn.net/preview.mp3?token=old" };
    const after = { ...before, popularity: 60, previewUrl: "https://cdnt-preview.dzcdn.net/preview.mp3?token=new" };
    expect(featureInput(before)).toBe(featureInput(after));
    expect(reusableChecks(before, after, done)).toEqual(done);
  });
  it("recomputes only lyrics when their source inputs change", () => {
    const before = track("1");
    expect(reusableChecks(before, { ...before, title: "New title" }, done)).toEqual({ ...done, lyrics: false });
  });
  it("recomputes sound only for a changed preview", () => {
    const before = { ...track("1"), previewUrl: "https://cdnt-preview.dzcdn.net/a.mp3" };
    expect(reusableChecks(before, { ...before, previewUrl: "https://cdnt-preview.dzcdn.net/b.mp3" }, done)).toEqual({ ...done, sound: false });
  });
  it("stores absent evidence as masked null, not a fabricated zero vector", () => {
    const absent: Track = { id: "2", title: "Song", artist: "Artist", artistId: "1", genres: [], popularity: 50, links: {}, lyrics: { status: "missing" }, timbre: { status: "unavailable" } };
    const features = featureVectors(absent);
    expect(features.vectors.theme).toBeNull();
    expect(features.vectors.sound).toBeNull();
    expect(features.evidence).toEqual({ theme: false, genre: false, texture: false, tempo: false, harmony: false });
  });
  it("gives identical ordered songs and percentages to devices with the same snapshot and criteria", () => {
    const ref = track("9"), songs = [track("2"), track("1")];
    const first = applyFilters(recommend(ref, songs, DEFAULT_WEIGHTS), DEFAULT_FILTERS, ref);
    const second = applyFilters(recommend(JSON.parse(JSON.stringify(ref)) as Track, JSON.parse(JSON.stringify(songs)) as Track[], DEFAULT_WEIGHTS), DEFAULT_FILTERS, ref);
    expect(first.map((r) => [r.track.id, r.overall])).toEqual(second.map((r) => [r.track.id, r.overall]));
    expect(first.map((r) => r.track.id)).toEqual(["1", "2"]);
  });
  it("recalculates scores when priorities change instead of persisting fixed matches", () => {
    const ref = track("9"), song = { ...track("1"), genres: ["Rock"] };
    expect(recommend(ref, [song], { theme: 100, genre: 0, composition: 0 })[0]?.overall)
      .not.toBe(recommend(ref, [song], { theme: 0, genre: 100, composition: 0 })[0]?.overall);
  });
});