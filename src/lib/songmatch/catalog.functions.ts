import type { Credits } from "./open-data.server";
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import * as dz from "./deezer.server";
import { instruments, lyricInfo, styleTagsBatch } from "./open-data.server";
import { readAnalysis, saveLyrics, saveStyle, type CachedAnalysis } from "./analysis-cache.server";
import type { LyricInfo, StyleTags, Track } from "./types";

const idSchema = z.object({ id: z.string().regex(/^\d{1,15}$/) });
const trackSchema = z.object({
  id: z.string().regex(/^\d{1,15}$/),
  title: z.string().max(300),
  artist: z.string().max(300),
  artistId: z.string().regex(/^\d{1,15}$/),
}).passthrough();

type LyricItem = { id: string; title: string; artist: string; durationSec?: number | undefined };

/** Lyric readings: shared cache first, then a fresh lookup. Songs whose lookup failed temporarily are left out. */
async function lyricsFor(items: LyricItem[]): Promise<Record<string, LyricInfo>> {
  const cached = await readAnalysis(items.map((i) => i.id));
  const out: Record<string, LyricInfo> = {};
  const fresh: Record<string, LyricInfo> = {};
  await Promise.all(items.map(async (i) => {
    const hit = cached[i.id]?.lyrics;
    if (hit) { out[i.id] = hit; return; }
    const got = await lyricInfo(i.title, i.artist, i.durationSec);
    if (got) { out[i.id] = got; fresh[i.id] = got; }
  }));
  await saveLyrics(fresh);
  return out;
}

export const searchCatalog = createServerFn({ method: "GET" })
  .inputValidator((d) => z.object({ q: z.string().trim().min(1).max(120) }).parse(d))
  .handler(async ({ data }): Promise<Track[]> => dz.search(data.q));

/** Reference song with details and its lyric reading (missing lyrics stay undefined so the page can retry). */
export const getCatalogTrack = createServerFn({ method: "GET" })
  .inputValidator((d) => idSchema.parse(d))
  .handler(async ({ data }): Promise<Track | null> => {
    const t = await dz.track(data.id);
    if (!t) return null;
    const l = await lyricsFor([{ id: t.id, title: t.title, artist: t.artist, durationSec: t.durationSec }]);
    return { ...t, lyrics: l[t.id] };
  });

export const getFreshPreview = createServerFn({ method: "POST" })
  .inputValidator((d) => z.object({ id: z.string().regex(/^\d{1,15}$/), title: z.string().max(300), artist: z.string().max(300) }).parse(d))
  .handler(async ({ data }) => dz.freshPreview(data.id, data.title, data.artist));

export const getChart = createServerFn({ method: "GET" }).handler(async (): Promise<Track[]> => dz.chart());

/** Candidate songs (basic details only); enrich them in batches with enrichCandidates. */
export const getSimilarCandidates = createServerFn({ method: "POST" })
  .inputValidator((d) => z.object({ ref: trackSchema, genres: z.array(z.string().max(60)).max(5).default([]) }).parse(d) as unknown as { ref: Track; genres: string[] })
  .handler(async ({ data }): Promise<Track[]> => dz.candidateList(data.ref, data.genres));

export const enrichCandidates = createServerFn({ method: "POST" })
  .inputValidator((d) => z.object({ tracks: z.array(trackSchema).max(10) }).parse(d) as unknown as { tracks: Track[] })
  .handler(async ({ data }): Promise<Track[]> => dz.enrichMany(data.tracks));

export const getGenres = createServerFn({ method: "GET" }).handler(async (): Promise<string[]> => dz.genreList());

export const getInstruments = createServerFn({ method: "GET" })
  .inputValidator((d) => z.object({ isrc: z.string().regex(/^[A-Z0-9]{12}$/i) }).parse(d))
  .handler(async ({ data }): Promise<Credits | null> => instruments(data.isrc));

/** Theme/mood labels from lyrics for up to 10 songs (lyric text never leaves the server). */
export const getLyricInfo = createServerFn({ method: "POST" })
  .inputValidator((d) =>
    z.object({ items: z.array(z.object({ id: z.string().max(20), title: z.string().max(300), artist: z.string().max(300), durationSec: z.number().optional() })).max(10) }).parse(d),
  )
  .handler(async ({ data }): Promise<Record<string, LyricInfo>> => lyricsFor(data.items));

/** Community style tags for up to 100 recordings (by ISRC). Songs whose lookup failed are left out. */
export const getStyleTags = createServerFn({ method: "POST" })
  .inputValidator((d) => z.object({ items: z.array(z.object({ id: z.string().max(20), isrc: z.string().regex(/^[A-Z0-9]{12}$/i) })).max(100) }).parse(d))
  .handler(async ({ data }): Promise<Record<string, StyleTags | null>> => {
    const cached = await readAnalysis(data.items.map((i) => i.id));
    const out: Record<string, StyleTags | null> = {};
    const todo = data.items.filter((i) => {
      const c = cached[i.id];
      if (c && "style" in c) { out[i.id] = c.style ?? null; return false; }
      return true;
    });
    if (todo.length) {
      const byIsrc = await styleTagsBatch(todo.map((i) => i.isrc));
      const fresh: Record<string, StyleTags | null> = {};
      for (const i of todo) {
        const k = i.isrc.toUpperCase();
        if (k in byIsrc) fresh[i.id] = out[i.id] = byIsrc[k] ?? null;
      }
      await saveStyle(fresh);
    }
    return out;
  });

/** Everything already analysed for these songs (any visitor), so finished work is never repeated. */
export const getCachedAnalysis = createServerFn({ method: "POST" })
  .inputValidator((d) => z.object({ ids: z.array(z.string().regex(/^\d{1,15}$/)).max(120) }).parse(d))
  .handler(async ({ data }): Promise<Record<string, CachedAnalysis>> => readAnalysis(data.ids));

const unit = z.number().min(0).max(1);
const chordSchema = z.union([
  z.object({
    status: z.literal("found"),
    key: z.string().max(12),
    mode: z.enum(["major", "minor"]),
    chords: z.array(z.string().max(8)).max(64),
    numerals: z.array(z.string().max(8)).max(64),
    pattern: z.string().max(60).nullable(),
    clarity: z.number().min(0).max(1),
  }),
  z.object({ status: z.literal("unclear") }),
]);
const profileSchema = z.object({ bass: unit, harmonic: unit, bright: unit, perc: unit, tonal: unit, bpm: z.number().min(40).max(240).optional(), chroma: z.array(unit).length(12).optional() });
const timbreSchema = z.union([
  z.object({ status: z.literal("found"), detected: z.array(z.object({ name: z.string().max(60), strength: unit })).max(12), profile: profileSchema.optional() }),
  z.object({ status: z.literal("unclear"), profile: profileSchema.optional() }),
]);

/** Compatibility endpoint for old clients; browser-authored scans no longer write shared analysis. */
export const savePreviewScans = createServerFn({ method: "POST" })
  .inputValidator((d) => z.object({ items: z.array(z.object({ id: z.string().regex(/^\d{1,15}$/), chords: chordSchema, timbre: timbreSchema })).max(40) }).parse(d))
  .handler(async (): Promise<{ ok: true }> => {
    return { ok: true };
  });

export const getInspiredBy = createServerFn({ method: "POST" })
  .inputValidator((d) => z.object({ artistIds: z.array(z.string().regex(/^\d{1,15}$/)).min(1).max(30), exclude: z.array(z.string().max(20)).max(60) }).parse(d))
  .handler(async ({ data }): Promise<Track | null> => dz.inspiredBy(data.artistIds, data.exclude));
