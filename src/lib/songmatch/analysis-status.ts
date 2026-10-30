import type { Track } from "./types";

/**
 * Which checks a song has been through before it may be ranked.
 * - done: a definitive answer (including "no lyrics exist" or "no preview") — missing data is an answer, not a failure
 * - failed: gave up after retries (temporary errors, or still unfinished at the safety cutoff)
 * - pending: still running
 */
export type Check = "details" | "lyrics" | "style" | "sound";
export const CHECKS: Check[] = ["details", "lyrics", "style", "sound"];
export type CheckState = "done" | "pending" | "failed";

export interface PipelineState {
  /** ids whose song details (tempo, genres, preview) are in */
  enriched: ReadonlySet<string>;
  /** id in map = style tags checked (value may be null = none exist) */
  styleMap: Readonly<Record<string, unknown>>;
  chordMap: Readonly<Record<string, unknown>>;
  timbreMap: Readonly<Record<string, unknown>>;
  /** `${id}:${check}` given up after retries */
  gaveUp: ReadonlySet<string>;
}

export function checkStates(t: Track, s: PipelineState, isReference = false): Record<Check, CheckState> {
  const failed = (c: Check) => s.gaveUp.has(`${t.id}:${c}`);
  const details: CheckState = isReference || s.enriched.has(t.id) ? "done" : failed("details") ? "failed" : "pending";
  const lyrics: CheckState = t.lyrics ? "done" : failed("lyrics") ? "failed" : "pending";
  const style: CheckState = t.id in s.styleMap || (details === "done" && !t.isrc) ? "done" : failed("style") || details === "failed" ? "failed" : "pending";
  const sound: CheckState = t.id in s.chordMap && t.id in s.timbreMap ? "done" : failed("sound") || details === "failed" ? "failed" : "pending";
  return { details, lyrics, style, sound };
}

/** Every check finished with a definitive answer: safe to rank alongside other fully checked songs. */
export const fullyAnalysed = (t: Track, s: PipelineState, isReference = false) =>
  CHECKS.every((c) => checkStates(t, s, isReference)[c] === "done");

const STAGES: Record<Check, string> = {
  details: "Looking up song details",
  lyrics: "Reading lyrics for theme",
  sound: "Listening to previews",
  style: "Checking styles",
};

/** Progress over the reference and every candidate. `settled` = nothing left running. */
export function pipelineProgress(ref: Track, candidates: Track[], s: PipelineState) {
  const all = [ref, ...candidates];
  const per: Record<Check, number> = { details: 0, lyrics: 0, style: 0, sound: 0 };
  let analysed = 0;
  for (const t of all) {
    const st = checkStates(t, s, t.id === ref.id);
    CHECKS.forEach((c) => { if (st[c] !== "pending") per[c]++; });
    if (t.id !== ref.id && CHECKS.every((c) => st[c] === "done")) analysed++;
  }
  const n = all.length;
  const settledCount = CHECKS.reduce((x, c) => x + per[c], 0);
  const order: Check[] = ["details", "lyrics", "sound", "style"];
  const next = order.find((c) => per[c] < n);
  return {
    pct: Math.min(100, Math.round(10 + (90 * settledCount) / (4 * n))),
    stage: next ? STAGES[next] : "Ranking",
    settled: settledCount === 4 * n,
    analysed,
  };
}

/** Runs fn with growing pauses between attempts until it reports nothing left to do. */
export async function withRetries<T>(items: T[], attempt: (items: T[]) => Promise<T[]>, opts: { tries?: number; delays?: number[]; live?: () => boolean } = {}): Promise<T[]> {
  const tries = opts.tries ?? 3, delays = opts.delays ?? [1500, 4000, 8000];
  let left = items;
  for (let i = 0; i < tries && left.length; i++) {
    if (i > 0) await new Promise((r) => setTimeout(r, delays[i - 1] ?? 4000));
    if (opts.live && !opts.live()) return [];
    left = await attempt(left).catch(() => left);
  }
  return left; // still unfinished after every try
}
