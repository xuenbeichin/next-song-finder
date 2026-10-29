import type { Credits } from "./open-data.server";
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import * as dz from "./deezer.server";
import { instruments, lyricInfo, styleTagsBatch } from "./open-data.server";
import type { LyricInfo, StyleTags, Track } from "./types";

const idSchema = z.object({ id: z.string().regex(/^\d{1,15}$/) });
const trackSchema = z.object({
  id: z.string().regex(/^\d{1,15}$/),
  title: z.string().max(300),
  artist: z.string().max(300),
  artistId: z.string().regex(/^\d{1,15}$/),
}).passthrough();

export const searchCatalog = createServerFn({ method: "GET" })
  .inputValidator((d) => z.object({ q: z.string().trim().min(1).max(120) }).parse(d))
  .handler(async ({ data }): Promise<Track[]> => dz.search(data.q));

export const getCatalogTrack = createServerFn({ method: "GET" })
  .inputValidator((d) => idSchema.parse(d))
  .handler(async ({ data }): Promise<Track | null> => dz.track(data.id));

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
  .handler(async ({ data }): Promise<Record<string, LyricInfo>> => {
    const out = await Promise.all(data.items.map(async (i) => [i.id, await lyricInfo(i.title, i.artist, i.durationSec)] as const));
    return Object.fromEntries(out);
  });

/** Community style tags for up to 100 recordings (by ISRC), fetched in a few batched requests. */
export const getStyleTags = createServerFn({ method: "POST" })
  .inputValidator((d) => z.object({ items: z.array(z.object({ id: z.string().max(20), isrc: z.string().regex(/^[A-Z0-9]{12}$/i) })).max(100) }).parse(d))
  .handler(async ({ data }): Promise<Record<string, StyleTags | null>> => {
    const byIsrc = await styleTagsBatch(data.items.map((i) => i.isrc));
    return Object.fromEntries(data.items.map((i) => [i.id, byIsrc[i.isrc.toUpperCase()] ?? null]));
  });

export const getInspiredBy = createServerFn({ method: "POST" })
  .inputValidator((d) => z.object({ artistIds: z.array(z.string().regex(/^\d{1,15}$/)).min(1).max(30), exclude: z.array(z.string().max(20)).max(60) }).parse(d))
  .handler(async ({ data }): Promise<Track | null> => dz.inspiredBy(data.artistIds, data.exclude));
