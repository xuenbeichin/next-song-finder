import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import { authenticateCronRequest } from "@/integrations/supabase/cron-auth";

const body = z.object({ kind: z.literal("daily") });

/** Daily schedule only: queues the warm-up of popular and newly released songs; returns nothing about them. */
export const Route = createFileRoute("/api/public/songmatch/warmup")({
  server: { handlers: { POST: async ({ request }) => {
    const refused = await authenticateCronRequest(request);
    if (refused) return refused;
    if (!body.safeParse(await request.json().catch(() => null)).success) return new Response("Invalid job", { status: 400 });
    const { queueWarmup } = await import("@/lib/songmatch/discovery.server");
    return Response.json(await queueWarmup());
  } } },
});
