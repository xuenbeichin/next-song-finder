import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import * as dz from "./deezer.server";
import { instruments } from "./open-data.server";
import type { Track } from "./types";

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

export const getSimilarCandidates = createServerFn({ method: "POST" })
  .inputValidator((d) => z.object({ ref: trackSchema, genres: z.array(z.string().max(60)).max(5).default([]) }).parse(d) as unknown as { ref: Track; genres: string[] })
  .handler(async ({ data }): Promise<Track[]> => dz.candidates(data.ref, data.genres));

export const getGenres = createServerFn({ method: "GET" }).handler(async (): Promise<string[]> => dz.genreList());

export const getInstruments = createServerFn({ method: "GET" })
  .inputValidator((d) => z.object({ isrc: z.string().regex(/^[A-Z0-9]{12}$/i) }).parse(d))
  .handler(async ({ data }): Promise<string[] | null> => instruments(data.isrc));
