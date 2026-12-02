import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";

const body = z.object({ kind: z.literal("recover") });

/** Owner recovery: requires the backend processor secret; public visitors cannot clear pauses. */
export const Route = createFileRoute("/api/public/songmatch/recover")({
  server: { handlers: { POST: async ({ request }) => {
    const secret = process.env["SONGMATCH_WORKER_SECRET"];
    if (!secret) return new Response("Unavailable", { status: 503 });
    const { createHash, timingSafeEqual } = await import("node:crypto");
    const digest = (text: string) => createHash("sha256").update(text).digest();
    const provided = request.headers.get("authorization")?.replace(/^Bearer /, "") ?? "";
    if (!timingSafeEqual(digest(provided), digest(secret))) return new Response("Unauthorized", { status: 401 });
    if (!body.safeParse(await request.json().catch(() => null)).success) return new Response("Invalid request", { status: 400 });
    const { recoverProcessing } = await import("@/lib/songmatch/discovery.server");
    return Response.json(await recoverProcessing());
  } } },
});
