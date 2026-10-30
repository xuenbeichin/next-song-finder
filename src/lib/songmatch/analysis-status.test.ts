import { describe, expect, it } from "vitest";
import { fullyAnalysed, pipelineProgress, withRetries, type PipelineState } from "./analysis-status";
import { recommend, weightedScore } from "./similarity";
import { DEFAULT_WEIGHTS } from "./store";
import { isAliasName } from "./deezer.server";
import type { Track } from "./types";

const mk = (p: Partial<Track>): Track => ({ id: "1", title: "t", artist: "a", artistId: "10", genres: [], popularity: 50, links: {}, ...p });
const state = (p: Partial<PipelineState> = {}): PipelineState => ({ enriched: new Set(), styleMap: {}, chordMap: {}, timbreMap: {}, gaveUp: new Set(), ...p });
const done = (ids: string[]) => ({
  enriched: new Set(ids),
  styleMap: Object.fromEntries(ids.map((i) => [i, null])),
  chordMap: Object.fromEntries(ids.map((i) => [i, { status: "unavailable" }])),
  timbreMap: Object.fromEntries(ids.map((i) => [i, { status: "unavailable" }])),
});

describe("analysis completeness", () => {
  it("missing data (no lyrics exist, no preview) is a finished check, not an unfinished one", () => {
    const t = mk({ id: "2", isrc: "USAAA0000001", lyrics: { status: "missing" } });
    expect(fullyAnalysed(t, state(done(["2"])))).toBe(true);
  });
  it("a song still waiting on lyrics is not ranked and keeps the page loading", () => {
    const ref = mk({ id: "1", lyrics: { status: "missing" } });
    const t = mk({ id: "2", isrc: "USAAA0000001" });
    const s = state(done(["1", "2"]));
    expect(fullyAnalysed(t, s)).toBe(false);
    expect(pipelineProgress(ref, [t], s).settled).toBe(false);
  });
  it("a song whose lookup kept failing is left out of the ranking, but the page can finish", () => {
    const ref = mk({ id: "1", lyrics: { status: "missing" } });
    const t = mk({ id: "2", isrc: "USAAA0000001" });
    const s = state({ ...done(["1", "2"]), gaveUp: new Set(["2:lyrics"]) });
    expect(fullyAnalysed(t, s)).toBe(false);
    const p = pipelineProgress(ref, [t], s);
    expect(p.settled).toBe(true);
    expect(p.analysed).toBe(0);
  });
  it("if song details never arrive, the checks that need them count as failed, not pending", () => {
    const ref = mk({ id: "1", lyrics: { status: "missing" } });
    const t = mk({ id: "2", lyrics: { status: "missing" } });
    const s = state({ ...done(["1"]), gaveUp: new Set(["2:details"]) });
    expect(pipelineProgress(ref, [t], s).settled).toBe(true);
  });
});

describe("slow and failing responses", () => {
  it("retries a failed lookup and succeeds when the service recovers", async () => {
    let calls = 0;
    const left = await withRetries(["a", "b"], async (items) => {
      calls++;
      await new Promise((r) => setTimeout(r, 20)); // slow reply
      if (calls === 1) throw new Error("timeout");
      return calls === 2 ? items.filter((i) => i === "b") : [];
    }, { delays: [5, 5] });
    expect(left).toEqual([]);
    expect(calls).toBe(3);
  });
  it("gives up after 3 tries and reports what is still unfinished", async () => {
    let calls = 0;
    const left = await withRetries(["a"], async (items) => { calls++; return items; }, { delays: [1, 1] });
    expect(left).toEqual(["a"]);
    expect(calls).toBe(3);
  });
  it("stops retrying once the search is no longer on screen", async () => {
    let calls = 0;
    const left = await withRetries(["a"], async (items) => { calls++; return items; }, { delays: [1, 1], live: () => calls < 1 });
    expect(calls).toBe(1);
    expect(left).toEqual([]);
  });
});

describe("scoring with missing data", () => {
  it("a category with no data is left out instead of counting as 0%", () => {
    expect(weightedScore({ theme: 0, genre: 80, composition: 80 }, DEFAULT_WEIGHTS, { theme: 0, genre: 1, composition: 1 })).toBeGreaterThan(55);
  });
  it("a song judged on less evidence doesn't outrank an equally close song judged on everything", () => {
    const full = weightedScore({ theme: 80, genre: 80, composition: 80 }, DEFAULT_WEIGHTS);
    const partial = weightedScore({ theme: 0, genre: 80, composition: 80 }, DEFAULT_WEIGHTS, { theme: 0, genre: 1, composition: 1 });
    expect(full).toBe(80);
    expect(partial).toBeLessThan(full);
  });
  it("a song compared only on tempo/loudness can't outrank a fully compared, reasonably close song", () => {
    const tempoOnly = weightedScore({ theme: 0, genre: 0, composition: 90 }, DEFAULT_WEIGHTS, { theme: 0, genre: 0, composition: 0.35 });
    const fullyCompared = weightedScore({ theme: 70, genre: 50, composition: 75 }, DEFAULT_WEIGHTS, { theme: 1, genre: 0.6, composition: 1 });
    expect(tempoOnly).toBeLessThan(fullyCompared);
  });
  it("cards never say a song has 'no clear theme'", () => {
    const ref = mk({ id: "1", lyrics: { status: "found", themes: [], valence: -0.4, cues: {} } });
    const [r] = recommend(ref, [mk({ id: "2", lyrics: { status: "found", themes: ["Heartbreak"], valence: -0.5, cues: {} } })], DEFAULT_WEIGHTS);
    expect(r!.details.theme.text.toLowerCase()).not.toContain("no clear");
  });
});

describe("same singer under two catalog profiles", () => {
  it("links a name with its translation in another script", () => {
    expect(isAliasName("LBI", "LBI利比")).toBe(true);
    expect(isAliasName("LBI利比", "LBI 利比")).toBe(true);
    expect(isAliasName("LBI利比", "LBI利比（时柏尘）")).toBe(true);
  });
  it("doesn't link different artists that merely share part of a name", () => {
    expect(isAliasName("Jay", "Jay Chou")).toBe(false);
    expect(isAliasName("LBI", "LBI&Tyson Yoshi")).toBe(false);
    expect(isAliasName("LBI", "O.B.I.")).toBe(false);
  });
});
