import { createServerFn } from "@tanstack/react-start";
import { getRequest } from "@tanstack/react-start/server";
import { z } from "zod";
import { discoveryStatus, enqueueDiscovery, runDiscoveryBackground } from "./discovery.server";

const input = z.object({ id: z.string().regex(/^\d{1,15}$/), genres: z.array(z.string().trim().min(1).max(60)).max(3).default([]), revision: z.string().uuid().optional() });
export const readDiscovery = createServerFn({ method: "GET" })
  .inputValidator((value) => input.parse(value))
  .handler(({ data }) => discoveryStatus(data.id, data.genres, data.revision));
export const startDiscovery = createServerFn({ method: "POST" })
  .inputValidator((value) => input.omit({ revision: true }).parse(value))
  .handler(async ({ data }) => {
    await enqueueDiscovery(data.id, data.genres, process.env["SONGMATCH_WORKER_SECRET"]);
    await runDiscoveryBackground(getRequest());
    return discoveryStatus(data.id, data.genres);
  });