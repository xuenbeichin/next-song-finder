import { createFileRoute } from "@tanstack/react-router";
import { authenticateCronRequest } from "@/integrations/supabase/cron-auth";

export const Route = createFileRoute("/api/public/songmatch/process")({
  server: { handlers: { POST: async ({ request }) => {
    const secret = process.env["SONGMATCH_WORKER_SECRET"];
    const { createHash, timingSafeEqual } = await import("node:crypto");
    const digest = (text: string) => createHash("sha256").update(text).digest();
    const provided = request.headers.get("authorization")?.replace(/^Bearer /, "") ?? "";
    const webhook = secret && timingSafeEqual(digest(provided), digest(secret));
    if (!webhook) {
      const refused = await authenticateCronRequest(request);
      if (refused) return refused;
    }
    const body: unknown = await request.json().catch(() => null);
    if (!body || typeof body !== "object" || !("kind" in body) || body.kind !== "tick") return new Response("Invalid job", { status: 400 });
    const { runDiscoveryBackground } = await import("@/lib/songmatch/discovery.server");
    await runDiscoveryBackground(request);
    return Response.json({ accepted: true });
  } } },
});