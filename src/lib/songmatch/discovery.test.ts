import { describe, expect, it } from "vitest";
import { checksComplete, currentChecksComplete, discoveryKey, expandedDiscovery, expansionGenres, featureInput, featureVectors, hasBlockedCheck,
  processingFailure, reusableChecks, withLibraryPicks, warmupPicks, candidateMaxAgeMs, rescanWaitMs, type DiscoveryResponse } from "./discovery";
import { applyFilters, recommend } from "./similarity";
import { DEFAULT_FILTERS, DEFAULT_WEIGHTS } from "./store";
import type { Track } from "./types";

const track = (id: string): Track => ({ id, title: "Song", artist: "Artist", artistId: "1", genres: ["Pop"], popularity: 50, links: {},
  lyrics: { status: "found", themes: ["Heartbreak"], valence: -0.5, cues: {} },
  chords: { status: "unclear" }, timbre: { status: "unclear", profile: { bass: 0.5, harmonic: 0.8, bright: 0.2, perc: 0.4, tonal: 0.8, bpm: 90, chroma: Array.from({ length: 12 }, () => 1 / 12), spectrum: [0.1, 0.2, 0.5, 0.15, 0.05], lift: 0.3 } },
});
const done = { details: true, lyrics: true, style: true, sound: true };

describe("shared discovery", () => {
  it("treats one song's declined lyric check as settled for that song only, never as complete", () => {
    expect(hasBlockedCheck({ lyrics: "lyric_reading_declined" })).toBe(true);
    expect(hasBlockedCheck({})).toBe(false);
    expect(checksComplete({ details: true, style: true, sound: true })).toBe(false);
  });
  it("defers only rate limits that never started, honouring the provider's wait", () => {
    expect(processingFailure({ code: "rate_limited", outcome: "not_started", retryAfter: 45 })).toEqual({ kind: "cooldown", ms: 45000 });
    expect(processingFailure({ code: "rate_limited", outcome: "not_started" })).toEqual({ kind: "cooldown", ms: 30000 });
  });
  it("never resumes credit, access, configuration or unknown outcomes automatically", () => {
    for (const code of ["payment_required", "permission_denied", "configuration_error", "authentication_error"]) {
      expect(processingFailure({ code, outcome: "not_started" }).kind).toBe("pause");
    }
    expect(processingFailure({ code: "rate_limited", outcome: "unknown" }).kind).toBe("pause");
    expect(processingFailure({ code: "timeout", outcome: "unknown" }).kind).toBe("pause");
  });
  const base: DiscoveryResponse = { status: "ready", pct: 100, snapshot: {
    revision: "base", scoringVersion: 2, reference: track("9"), candidates: [track("1")],
  } };
  it("filters the reference's own Pop genre without starting an expansion", () => {
    expect(expansionGenres(["Pop"], track("9"))).toEqual([]);
    expect(expansionGenres(["Pop", "Rock"], track("9"))).toEqual(["Rock"]);
  });
  it("keeps finished base songs while extra genre checks are pending or unavailable", () => {
    expect(expandedDiscovery(base, { status: "processing", pct: 51, snapshot: null })).toBe(base);
    expect(expandedDiscovery(base, { status: "unavailable", pct: 51, snapshot: null })).toBe(base);
  });
  it("adds completed expansion songs without replacing pinned base records", () => {
    const extra = { ...base, snapshot: { ...base.snapshot, revision: "extra", scoringVersion: 2,
      reference: track("9"), candidates: [{ ...track("1"), title: "Changed" }, track("2")] } };
    const merged = expandedDiscovery(base, extra);
    expect(merged.snapshot?.revision).toBe("base");
    expect(merged.snapshot?.candidates.map((t) => [t.id, t.title])).toEqual([["1", "Song"], ["2", "Song"]]);
  });
  it("does not merge another reference's expansion", () => {
    expect(expandedDiscovery(base, { ...base, snapshot: { revision: "other", scoringVersion: 2,
      reference: track("8"), candidates: [track("2")] } })).toBe(base);
  });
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
  it("redoes sound scans made before the chorus-focused scanner", () => {
    const before = track("1");
    const old: Track = { ...before, timbre: { status: "unclear", profile: { bass: 0.5, harmonic: 0.8, bright: 0.2, perc: 0.4, tonal: 0.8 } } };
    expect(reusableChecks(old, old, done).sound).toBe(false);
    expect(reusableChecks(before, before, done).sound).toBe(true);
    expect(currentChecksComplete(old, done)).toBe(false);
    expect(currentChecksComplete(before, done)).toBe(true);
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
  it("adds only fully checked, new, closest stored songs to the live candidates, at most two per artist", () => {
    const reference = track("ref"), live = { ...track("live"), title: "Live" };
    const stored = (id: string, artistId: string, bright: number): Track => {
      const base = track(id);
      return { ...base, title: id, artistId, relatedRank: 3, playlist: "Old search",
        timbre: { status: "unclear", profile: { ...base.timbre!.profile!, bright } } };
    };
    const neighbours = [
      { track: stored("far", "2", 1), checks: done }, { track: stored("close", "3", 0.2), checks: done },
      { track: stored("unfinished", "4", 0.2), checks: { details: true, style: true, sound: true } },
      { track: { ...live }, checks: done }, { track: reference, checks: done },
      { track: stored("a1", "5", 0.2), checks: done }, { track: stored("a2", "5", 0.2), checks: done }, { track: stored("a3", "5", 0.2), checks: done },
    ];
    const out = withLibraryPicks(reference, [live], neighbours);
    expect(out[0]).toBe(live);
    expect(out.map((t) => t.id)).toEqual(["live", "a1", "a2", "close", "far"]);
    expect(out[1]).toMatchObject({ fromLibrary: true });
    expect(out[1]).not.toHaveProperty("playlist");
    expect(out[1]?.relatedRank).toBeUndefined();
    expect(withLibraryPicks(reference, [live], neighbours, 1).map((t) => t.id)).toEqual(["live", "a1"]);
    expect(candidateMaxAgeMs(out[1]!)).toBeGreaterThan(candidateMaxAgeMs(live));
  });
});

describe("rescan", () => {
  const built = "2026-12-29T18:00:00.000Z", at = Date.parse(built);
  it("allows one rescan per song every ten minutes", () => {
    expect(rescanWaitMs(built, at + 9 * 60000)).toBe(60000);
    expect(rescanWaitMs(built, at + 10 * 60000)).toBe(0);
    expect(rescanWaitMs(built, at + 3600000)).toBe(0);
    expect(rescanWaitMs(null, at)).toBe(0);
  });
});

describe("daily warm-up", () => {
  const list = (prefix: string, n: number) => Array.from({ length: n }, (_, i) => track(`${prefix}${i}`));

  it("warms at most 100 songs a day", () => {
    expect(warmupPicks([list("chart", 100), list("new", 80)], new Set())).toHaveLength(100);
  });

  it("skips songs that already have a saved profile and never repeats a song", () => {
    const picks = warmupPicks([list("chart", 3), [track("chart1"), track("new0")]], new Set(["chart0"]));
    expect(picks.map((t) => t.id)).toEqual(["chart1", "chart2", "new0"]);
  });
});
