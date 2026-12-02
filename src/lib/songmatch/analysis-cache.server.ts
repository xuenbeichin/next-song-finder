import { createClient } from "@supabase/supabase-js";
import type { Database, Json } from "@/integrations/supabase/types";
import type { ChordInfo } from "./chords";
import type { TimbreInfo } from "./timbre";
import type { LyricInfo, StyleTags } from "./types";

/**
 * Shared, reusable per-song analysis (lyric theme labels, style tags, preview scans).
 * Only analysis inputs are stored — never match scores, which are recalculated for every search.
 * Bump VERSION when an analyser changes so old readings are ignored and redone.
 */
const VERSION = 1;

export interface CachedAnalysis {
  lyrics?: LyricInfo;
  /** present (possibly null = none found) only once style tags were checked */
  style?: StyleTags | null;
  chords?: ChordInfo;
  timbre?: TimbreInfo;
}

function reader() {
  const key = process.env["SUPABASE_PUBLISHABLE_KEY"] ?? "";
  return createClient<Database>(process.env["SUPABASE_URL"] ?? "", key, {
    auth: { persistSession: false, autoRefreshToken: false, storage: undefined },
    global: {
      fetch: (input, init) => {
        const h = new Headers(init?.headers);
        if (key.startsWith("sb_") && h.get("Authorization") === `Bearer ${key}`) h.delete("Authorization");
        h.set("apikey", key);
        return fetch(input, { ...init, headers: h });
      },
    },
  });
}

/** Cached analysis for up to a few hundred songs. Never throws: a cache outage just means recomputing. */
export async function readAnalysis(ids: string[]): Promise<Record<string, CachedAnalysis>> {
  const out: Record<string, CachedAnalysis> = {};
  if (!ids.length || !process.env["SUPABASE_URL"]) return out;
  try {
    const { data, error } = await reader()
      .from("song_analysis")
      .select("track_id, lyrics, style, style_checked, chords, timbre")
      .eq("version", VERSION)
      .in("track_id", [...new Set(ids)]);
    if (error) { console.error("Analysis cache read failed", error.message); return out; }
    for (const r of data ?? []) {
      const a: CachedAnalysis = {};
      if (r.lyrics) a.lyrics = r.lyrics as unknown as LyricInfo;
      if (r.style_checked) a.style = (r.style as unknown as StyleTags | null) ?? null;
      // Preview scans from before tempo/harmony fingerprints were added are redone once.
      const timbre = r.timbre as unknown as TimbreInfo | null;
      if (timbre && isCurrentScan(timbre)) {
        if (r.chords) a.chords = r.chords as unknown as ChordInfo;
        a.timbre = timbre;
      }
      out[r.track_id] = a;
    }
  } catch (e) {
    console.error("Analysis cache read error", String(e));
  }
  return out;
}

/** A scan is current once it carries the harmony fingerprint (or found nothing to fingerprint). */
const isCurrentScan = (t: TimbreInfo) => t.status === "unavailable" || !t.profile || Array.isArray(t.profile.chroma) && Array.isArray(t.profile.spectrum);

type Row = Database["public"]["Tables"]["song_analysis"]["Insert"];
async function upsert(rows: Row[]) {
  if (!rows.length) return;
  try {
    // privileged writes: only server-computed or validated analysis reaches here
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { error } = await supabaseAdmin.from("song_analysis").upsert(rows, { onConflict: "track_id" });
    if (error) console.error("Analysis cache write failed", error.message);
  } catch (e) {
    console.error("Analysis cache write error", String(e));
  }
}

const now = () => new Date().toISOString();

/** Only definitive readings are stored (found / instrumental / no lyrics exist); temporary failures are never cached. */
export const saveLyrics = (items: Record<string, LyricInfo>) =>
  upsert(Object.entries(items).map(([track_id, l]) => ({ track_id, version: VERSION, lyrics: l as unknown as Json, lyrics_at: now(), updated_at: now() })));

export const saveStyle = (items: Record<string, StyleTags | null>) =>
  upsert(Object.entries(items).map(([track_id, s]) => ({ track_id, version: VERSION, style: s as unknown as Json, style_checked: true, style_at: now(), updated_at: now() })));

/** Preview scans run in the visitor's browser; the first current reading for a song is kept; outdated scans are replaced. */
export async function saveScans(items: { id: string; chords: ChordInfo; timbre: TimbreInfo }[]) {
  if (!items.length) return;
  const have = await readAnalysis(items.map((i) => i.id));
  const fresh = items.filter((i) => !have[i.id]?.timbre);
  await upsert(fresh.map((i) => ({ track_id: i.id, version: VERSION, chords: i.chords as unknown as Json, timbre: i.timbre as unknown as Json, scan_at: now(), updated_at: now() })));
}
