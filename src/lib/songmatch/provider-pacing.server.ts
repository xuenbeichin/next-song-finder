export class ProcessingPaused extends Error {}
/** A provider declined one song's check: that song is excluded, other work continues. */
export class SongBlocked extends Error {}

/** Database slots serialize request starts across visitors and worker instances. */
export async function providerPace(provider: string, gapMs: number) {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data: control, error } = await supabaseAdmin.from("song_processing_control").select("paused_reason").eq("singleton", true).single();
  if (error) throw new Error("Processing settings unavailable");
  // The job entry point enforces pauses; ordinary catalog search remains available.
  const slot = await supabaseAdmin.rpc("songmatch_pace", { provider, gap_ms: gapMs });
  if (slot.error) throw new Error("Provider pacing unavailable");
  if (slot.data > 0) await new Promise((r) => setTimeout(r, slot.data));
}