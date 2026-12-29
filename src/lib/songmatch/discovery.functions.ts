import { createServerFn } from "@tanstack/react-start";
import { getRequest } from "@tanstack/react-start/server";
import { z } from "zod";
import { discoveryStatus, enqueueDiscovery, rescanDiscovery, runDiscoveryBackground } from "./discovery.server";

const input = z.object({ id: z.string().regex(/^\d{1,15}$/), genres: z.array(z.string().trim().min(1).max(60)).max(3).default([]), revision: z.string().uuid().optional(), after: z.string().uuid().optional() });
export const readDiscovery = createServerFn({ method: "GET" })
  .inputValidator((value) => input.parse(value))
  .handler(({ data }) => discoveryStatus(data.id, data.genres, data.revision, data.after));
export const startDiscovery = createServerFn({ method: "POST" })
  .inputValidator((value) => input.omit({ revision: true, after: true }).parse(value))
  .handler(async ({ data }) => {
    await enqueueDiscovery(data.id, data.genres, process.env["SONGMATCH_WORKER_SECRET"]);
    await runDiscoveryBackground(getRequest());
    return discoveryStatus(data.id, data.genres);
  });
export const rescanSong = createServerFn({ method: "POST" })
  .inputValidator((value) => input.pick({ id: true }).parse(value))
  .handler(async ({ data }) => {
    const result = await rescanDiscovery(data.id);
    if (result.started) await runDiscoveryBackground(getRequest());
    return result;
  });
