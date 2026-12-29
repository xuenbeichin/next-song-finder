import { GatewayError, listModels } from "@lovable.dev/ai-gateway";
import type { Database } from "@/integrations/supabase/types";
import { assertOk, inputHash, json } from "./backend-storage.server";
import { readAnalysis } from "./analysis-cache.server";
import * as catalog from "./deezer.server";
import { lyricInfo, styleTagsBatch } from "./open-data.server";
import { previewAnalysis } from "./preview-analysis.server";
import { ProcessingPaused, SongBlocked } from "./provider-pacing.server";
import { candidateMaxAgeMs, withLibraryPicks, checksComplete, discoveryKey, featureInput, featureVectors, FEATURE_VERSION, hasBlockedCheck,
  normalizedGenres, processingFailure, isWarmupKey, warmupPicks, WARMUP_KEY, rescanWaitMs, reusableChecks, currentChecksComplete, SCORING_VERSION, type AnalysisChecks, type BlockedChecks,
  type DiscoveryResponse, type RescanResponse } from "./discovery";
import type { Track } from "./types";

type FeatureRow = Database["public"]["Tables"]["song_features"]["Row"];
const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));
const now = () => new Date().toISOString();
const due = (value: string) => Date.parse(value) <= Date.now();
const parsed = <T>(value: unknown) => value as T;

export async function discoveryStatus(id: string, genres: string[], revision?: string, after?: string): Promise<DiscoveryResponse> {
  // Visitors read through this server boundary only; the tables are not directly exposed.
  const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
  const key = discoveryKey(id, genres);
  const snapshots = db.from("song_discovery_snapshots").select("revision,scoring_version,payload").eq("discovery_key", key);
  const snapshotQuery = revision ? snapshots.eq("revision", revision) : snapshots.order("created_at", { ascending: false }).limit(1);
  const [{ data: rows, error }, progress, control] = await Promise.all([
    snapshotQuery,
    db.from("song_discovery").select("status,progress,latest_revision").eq("discovery_key", key).maybeSingle(),
    db.from("song_processing_control").select("paused_reason,cooldown_until,lease_until").eq("singleton", true).single(),
  ]);
  assertOk(error); assertOk(progress.error); assertOk(control.error);
  if (!control.data) throw new Error("Processing settings unavailable");
  // While a requested rescan is under way, the visitor who asked waits for the rebuilt results instead of the ones being replaced.
  const replaced = !revision && !!after && rows?.[0]?.revision === after && !!progress.data && progress.data.status !== "ready";
  const row = replaced ? undefined : rows?.[0];
  if (row) {
    const contents = parsed<{ reference: Track; candidates: Track[] }>(row.payload);
    return { status: "ready", pct: 100, snapshot: { revision: row.revision, scoringVersion: row.scoring_version, ...contents } };
  }
  const pct = progress.data?.progress ?? 0;
  // A paused system or a declined reference ends loading instead of polling forever.
  if (revision || control.data.paused_reason || ["paused", "blocked"].includes(progress.data?.status ?? "")) {
    return { status: "unavailable", pct, snapshot: null };
  }
  const c = control.data;
  if ((!c.cooldown_until || due(c.cooldown_until)) && (!c.lease_until || due(c.lease_until))) {
    // Bounded by the database wake cooldown; resumes deferred work once a rate-limit window passes.
    const wake = await db.rpc("songmatch_wake");
    if (wake.error) console.error("Discovery wake failed", wake.error.message);
  }
  return { status: "processing", pct, snapshot: null };
}

/**
 * Visitor-requested rescan of one song's matches: its candidates are gathered again and every stored check for
 * those songs is redone. Published snapshots stay immutable; a new revision replaces the latest one when finished.
 * Declined lyric checks stay blocked (never replayed), and the cooldown plus queue cap bound the cost.
 */
export async function rescanDiscovery(id: string): Promise<RescanResponse> {
  const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
  const key = discoveryKey(id, []);
  const [job, latest, control, active] = await Promise.all([
    db.from("song_discovery").select("status,candidates,updated_at").eq("discovery_key", key).maybeSingle(),
    db.from("song_discovery_snapshots").select("revision,created_at").eq("discovery_key", key).order("created_at", { ascending: false }).limit(1),
    db.from("song_processing_control").select("paused_reason").eq("singleton", true).single(),
    db.from("song_discovery").select("discovery_key", { count: "exact", head: true }).in("status", ["queued", "running", "retry"]),
  ]);
  assertOk(job.error); assertOk(latest.error); assertOk(control.error); assertOk(active.error);
  const refuse = async (reason: NonNullable<RescanResponse["reason"]>, waitMinutes?: number): Promise<RescanResponse> =>
    ({ started: false, reason, ...(waitMinutes ? { waitMinutes } : {}), after: null, discovery: await discoveryStatus(id, []) });
  if (control.data?.paused_reason) return refuse("unavailable");
  const last = latest.data?.[0];
  if (!job.data || !last) return refuse("running");
  // A refresh that is actively working is left alone; one that has sat idle can be restarted by a rescan.
  if (job.data.status !== "ready" && rescanWaitMs(job.data.updated_at, Date.now())) return refuse("running");
  const wait = rescanWaitMs(last.created_at, Date.now());
  if (wait) return refuse("recent", Math.ceil(wait / 60000));
  if ((active.count ?? 0) >= 8) return refuse("busy");
  const ids = [...new Set([id, ...parsed<Track[]>(job.data.candidates ?? []).map((t) => t.id)])];
  for (let i = 0; i < ids.length; i += 100) {
    const part = ids.slice(i, i + 100);
    // Version 0 marks stored checks as outdated so they are redone rather than reused; refusals are left alone.
    const [stale, details] = await Promise.all([
      db.from("song_features").update({ version: 0, checks: json({}) }).in("track_id", part).eq("blocked", "{}"),
      db.from("song_catalog").update({ details_at: new Date(0).toISOString() }).in("track_id", part),
    ]);
    assertOk(stale.error); assertOk(details.error);
  }
  const claimed = await db.from("song_discovery").update({ status: "queued", reference: null, candidates: null,
    progress: 0, remaining_ticks: 64, retry_at: now(), attempts: 0, updated_at: now() }).eq("discovery_key", key).eq("updated_at", job.data.updated_at).select("discovery_key");
  assertOk(claimed.error);
  if (!claimed.data?.length) return refuse("running");
  return { started: true, after: last.revision, discovery: await discoveryStatus(id, [], undefined, last.revision) };
}

/** Inputs are IDs, never caller-authored tracks, features, URLs or processing settings. */
export async function enqueueDiscovery(id: string, genres: string[], secret: string | undefined) {
  const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
  const key = discoveryKey(id, genres);
  const existing = await db.from("song_discovery").select("status,refresh_after,updated_at").eq("discovery_key", key).maybeSingle();
  assertOk(existing.error);
  const row = existing.data;
  if (row?.status === "paused") {
    // A new visit retries a search stalled by song-level failures; system-wide pauses still need owner recovery.
    const control = await db.from("song_processing_control").select("paused_reason").eq("singleton", true).single();
    assertOk(control.error);
    if (!control.data?.paused_reason) {
      const resumed = await db.from("song_discovery").update({ status: "queued", attempts: 0, remaining_ticks: 64,
        retry_at: now(), updated_at: now() }).eq("discovery_key", key).eq("status", "paused");
      assertOk(resumed.error);
    }
    await db.rpc("songmatch_wake");
    return;
  }
  if (row && (row.status !== "ready" || !due(row.refresh_after))) {
    // A fresh user request can wake a recoverable expired lease, but never unpause provider denials.
    await db.rpc("songmatch_wake");
    return;
  }
  const track = await catalog.track(id);
  if (!track) throw new Error("Song unavailable");
  const count = await db.from("song_discovery").select("discovery_key", { count: "exact", head: true }).in("status", ["queued", "running", "retry"]);
  assertOk(count.error);
  if ((count.count ?? 0) >= 32) throw new Error("Discovery queue is busy");
  if (secret) {
    // Fixed same-project callback. It becomes available when this version is published.
    const settings = await db.from("song_processing_control").update({
      callback_url: "https://songmatches.dev/api/public/songmatch/process", callback_secret: secret,
    }).eq("singleton", true);
    assertOk(settings.error);
  }
  if (row) {
    const updated = await db.from("song_discovery").update({ status: "queued", reference: null, candidates: null,
      progress: 0, remaining_ticks: 64, retry_at: now(), attempts: 0, updated_at: now() }).eq("discovery_key", key).eq("status", "ready");
    assertOk(updated.error);
  } else {
    const inserted = await db.from("song_discovery").upsert({ discovery_key: key, reference_id: id,
      genres: json(normalizedGenres(genres)), reference: json(track) }, { onConflict: "discovery_key", ignoreDuplicates: true });
    assertOk(inserted.error);
  }
}

async function analyseTrack(seed: Track, batchStyles?: Awaited<ReturnType<typeof styleTagsBatch>>): Promise<{ track: Track; checks: AnalysisChecks; blocked: boolean; row: FeatureRow | null }> {
  const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
  const [stored, catalogRow] = await Promise.all([
    db.from("song_features").select("*").eq("track_id", seed.id).maybeSingle(),
    db.from("song_catalog").select("payload,details_at").eq("track_id", seed.id).maybeSingle(),
  ]);
  assertOk(stored.error); assertOk(catalogRow.error);
  const old = stored.data;
  if (old && !due(old.retry_at)) return { track: parsed<Track>(old.payload), checks: parsed<AnalysisChecks>(old.checks), blocked: hasBlockedCheck(old.blocked), row: old };
  let t: Track = catalogRow.data && Date.now() - Date.parse(catalogRow.data.details_at) < 86400000
    ? parsed<Track>(catalogRow.data.payload) : await catalog.enrich(seed);
  const hash = await inputHash(featureInput(t));
  const catalogWrite = await db.from("song_catalog").upsert({ track_id: t.id, payload: json(t), input_hash: hash,
    details_at: catalogRow.data && Date.now() - Date.parse(catalogRow.data.details_at) < 86400000 ? catalogRow.data.details_at : now(), updated_at: now() }, { onConflict: "track_id" });
  assertOk(catalogWrite.error);
  const isSame = old?.input_hash === hash && old.version === FEATURE_VERSION;
  if (isSame && old && currentChecksComplete(parsed<Track>(old.payload), parsed<AnalysisChecks>(old.checks))) {
    return { track: { ...parsed<Track>(old.payload), relatedRank: seed.relatedRank, playlist: seed.playlist }, checks: parsed<AnalysisChecks>(old.checks), blocked: false, row: old };
  }
  // A refusal for unchanged inputs is kept, never replayed automatically.
  const blocked: BlockedChecks = isSame && old ? { ...parsed<BlockedChecks>(old.blocked) } : {};
  const before = old ? parsed<Track>(old.payload) : null;
  // Version 0 marks a requested rescan: every check is tried again, and the last verified reading is kept only
  // when a re-check cannot finish, so a source outage never drops a song that was already fully checked.
  const rescan = !!old && !!before && old.version === 0;
  const prior: AnalysisChecks = rescan && before
    ? reusableChecks(before, t, { lyrics: before.lyrics !== undefined, style: before.style !== undefined, sound: !!before.timbre })
    : {};
  const checks: AnalysisChecks = old && before && old.version === FEATURE_VERSION
    ? reusableChecks(before, t, parsed<AnalysisChecks>(old.checks)) : { details: true };
  if (before) t = { ...t, ...(checks.lyrics ? { lyrics: before.lyrics } : {}),
    ...(checks.style ? { style: before.style } : {}), ...(checks.sound ? { chords: before.chords, timbre: before.timbre } : {}) };
  const cached = old ? {} : await readAnalysis([t.id]);
  const saved = cached[t.id];
  if (!checks.lyrics && saved?.lyrics) { t.lyrics = saved.lyrics; checks.lyrics = true; }
  if (!checks.style && saved && "style" in saved) { t.style = saved.style ?? null; checks.style = true; }
  // Legacy browser sound scans are deliberately ignored, never promoted to trusted backend features.
  const failures: unknown[] = [];
  await Promise.all([
    (async () => { if (checks.lyrics || blocked.lyrics) return; try {
      const lyrics = await lyricInfo(t.title, t.artist, t.durationSec);
      if (lyrics) { t.lyrics = lyrics; checks.lyrics = true; }
    } catch (error) { if (error instanceof SongBlocked) blocked.lyrics = error.message; else failures.push(error); } })(),
    (async () => { if (checks.style) return; try {
      if (!t.isrc) { t.style = null; checks.style = true; return; }
      const styles = batchStyles ?? await styleTagsBatch([t.isrc]);
      if (t.isrc.toUpperCase() in styles) { t.style = styles[t.isrc.toUpperCase()] ?? null; checks.style = true; }
    } catch (error) { failures.push(error); } })(),
    (async () => { if (checks.sound) return; try {
      // Stored preview links expire after ~20 minutes, so always scan a freshly signed one.
      const fresh = await catalog.freshPreview(t.id, t.title, t.artist);
      const scan = await previewAnalysis(fresh ? { ...t, previewUrl: fresh.url } : t); t = { ...t, ...scan }; checks.sound = true;
    } catch (error) { failures.push(error); } })(),
  ]);
  if (rescan && before) {
    if (!checks.lyrics && !blocked.lyrics && prior.lyrics) { t = { ...t, lyrics: before.lyrics }; checks.lyrics = true; }
    if (!checks.style && prior.style) { t = { ...t, style: before.style }; checks.style = true; }
    if (!checks.sound && prior.sound) { t = { ...t, chords: before.chords, timbre: before.timbre }; checks.sound = true; }
  }
  const fatal = failures.find((e) => e instanceof GatewayError || e instanceof ProcessingPaused);
  const isBlocked = hasBlockedCheck(blocked);
  const attempts = checksComplete(checks) || isBlocked ? 0 : (isSame ? old?.attempts ?? 0 : 0) + 1;
  const { vectors, evidence } = featureVectors(t);
  const write = await db.from("song_features").upsert({ track_id: t.id, input_hash: hash, version: FEATURE_VERSION,
    payload: json(t), checks: json(checks), blocked: json(blocked), vectors: json(vectors), evidence: json(evidence), attempts,
    retry_at: attempts ? new Date(Date.now() + (attempts >= 3 ? 300000 : attempts * 2000)).toISOString() : now(), updated_at: now(),
  }, { onConflict: "track_id" }).select("*").single();
  assertOk(write.error);
  if (fatal) throw fatal;
  return { track: { ...t, relatedRank: seed.relatedRank, playlist: seed.playlist }, checks, blocked: isBlocked, row: write.data };
}

/** Nearest already-analysed songs by stored sound and theme fingerprints; a failed lookup only means no extra picks. */
async function libraryNeighbours(id: string) {
  const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
  const near = await db.rpc("songmatch_neighbors", { ref: id, ver: FEATURE_VERSION, k: 40 });
  if (near.error) { console.error("Library lookup failed", near.error.message); return []; }
  return (near.data ?? []).map((r) => ({ track: parsed<Track>(r.payload), checks: parsed<AnalysisChecks>(r.checks) }));
}

/** Chart and new-release songs that have no finished profile yet (complete, refused and given-up songs are skipped). */
export async function warmupList(): Promise<Track[]> {
  const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
  const sources = await catalog.warmupSources();
  const ids = [...new Set(sources.flat().map((t) => t.id))];
  const known = new Set<string>();
  for (let i = 0; i < ids.length; i += 100) {
    const rows = await db.from("song_features").select("track_id").in("track_id", ids.slice(i, i + 100))
      .eq("version", FEATURE_VERSION).or("attempts.eq.0,attempts.gte.3");
    assertOk(rows.error);
    for (const r of rows.data ?? []) known.add(r.track_id);
  }
  return warmupPicks(sources, known);
}

/** Queues the daily warm-up on the shared processing queue; a run still in progress is left alone. */
export async function queueWarmup() {
  const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
  const existing = await db.from("song_discovery").select("status,updated_at").eq("discovery_key", WARMUP_KEY).maybeSingle();
  assertOk(existing.error);
  const row = existing.data;
  if (row && ["queued", "running", "retry"].includes(row.status) && Date.now() - Date.parse(row.updated_at) < 20 * 3600000) {
    await db.rpc("songmatch_wake");
    return { queued: false as const };
  }
  const queued = await db.from("song_discovery").upsert({ discovery_key: WARMUP_KEY, reference_id: "warm", genres: [], status: "queued",
    reference: null, candidates: null, progress: 0, remaining_ticks: 64, retry_at: now(), attempts: 0, updated_at: now() }, { onConflict: "discovery_key" });
  assertOk(queued.error);
  return { queued: true as const };
}

/** At most ten songs, one durable global lease, one gated next hop without redundant idle waits. */
export async function processDiscoveryTick() {
  const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
  const claim = await db.rpc("songmatch_claim");
  assertOk(claim.error);
  const token = claim.data;
  if (!token) return;
  const started = Date.now();
  let key: string | null = null;
  try {
    // Visitors' searches always go first; the daily warm-up only uses otherwise idle steps.
    const next = (warmup: boolean) => {
      const open = db.from("song_discovery").select("*").in("status", ["queued", "running", "retry"]).gt("remaining_ticks", 0).lte("retry_at", now());
      return (warmup ? open.like("discovery_key", "warm:%") : open.not("discovery_key", "like", "warm:%")).order("updated_at").limit(1).maybeSingle();
    };
    let request = await next(false);
    assertOk(request.error);
    if (!request.data) { request = await next(true); assertOk(request.error); }
    const job = request.data;
    if (!job) return;
    key = job.discovery_key;
    const begin = await db.from("song_discovery").update({ status: "running", remaining_ticks: job.remaining_ticks - 1, updated_at: now() }).eq("discovery_key", key);
    assertOk(begin.error);
    // A warm-up has no reference song and publishes nothing: it only fills in each listed song's own profile.
    const warm = isWarmupKey(key);
    const referenceSeed = warm ? null : job.reference ? parsed<Track>(job.reference) : await catalog.track(job.reference_id);
    if (!warm && !referenceSeed) throw new Error("Reference song unavailable");
    const reference = referenceSeed ? await analyseTrack(referenceSeed) : null;
    if (reference?.blocked) {
      // The reference cannot be fully checked; end this search safely without affecting others.
      const ended = await db.from("song_discovery").update({ status: "blocked", reference: json(reference.track), updated_at: now() }).eq("discovery_key", key);
      assertOk(ended.error); return;
    }
    if (reference && !currentChecksComplete(reference.track, reference.checks)) {
      const retry = await db.from("song_discovery").update({ status: "retry", reference: json(reference.track),
        retry_at: reference.row?.retry_at ?? new Date(Date.now() + 4000).toISOString(), progress: 5 }).eq("discovery_key", key);
      assertOk(retry.error); return;
    }
    const candidates = job.candidates ? parsed<Track[]>(job.candidates) : !reference ? await warmupList()
      : withLibraryPicks(reference.track, await catalog.candidateList(reference.track, parsed<string[]>(job.genres)), await libraryNeighbours(reference.track.id));
    if (!job.candidates) {
      if (!candidates.length && reference) throw new Error("Candidate catalog unavailable");
      const save = await db.from("song_discovery").update({ ...(reference ? { reference: json(reference.track) } : {}), candidates: json(candidates), progress: 10 }).eq("discovery_key", key);
      assertOk(save.error);
    }
    const loaded = await db.from("song_features").select("*").in("track_id", candidates.map((t) => t.id));
    assertOk(loaded.error);
    const byId = new Map((loaded.data ?? []).map((r) => [r.track_id, r]));
    const pending = candidates.filter((t) => {
      const r = byId.get(t.id);
      if (r && hasBlockedCheck(r.blocked) && r.version === FEATURE_VERSION && Date.now() - Date.parse(r.updated_at) <= 86400000) return false;
      return !r || r.version !== FEATURE_VERSION || Date.now() - Date.parse(r.updated_at) > candidateMaxAgeMs(t) || !currentChecksComplete(parsed<Track>(r.payload), parsed<AnalysisChecks>(r.checks));
    });
    // Pairs keep at most a few external connections open per phase; ten songs per tick, four at a time.
    const work = pending.filter((t) => !byId.get(t.id) || due(byId.get(t.id)?.retry_at ?? now())).slice(0, 10);
    const enrichedWork: Track[] = [];
    for (let i = 0; i < work.length; i += 4) enrichedWork.push(...await Promise.all(work.slice(i, i + 4).map((t) => catalog.enrich(t))));
    const stylesNeeded = enrichedWork.flatMap((t) => {
      const row = byId.get(t.id);
      // Outdated rows (other version, e.g. marked for a rescan) redo their style lookup too.
      return t.isrc && (!row || row.version !== FEATURE_VERSION || !parsed<AnalysisChecks>(row.checks).style) ? [t.isrc] : [];
    });
    const batchStyles = stylesNeeded.length ? await styleTagsBatch(stylesNeeded) : {};
    for (let i = 0; i < enrichedWork.length; i += 4) {
      await Promise.all(enrichedWork.slice(i, i + 4).map(async (t) => {
        const result = await analyseTrack(t, batchStyles);
        if (result.row) byId.set(t.id, result.row);
      }));
    }
    const completed = candidates.filter((t) => {
      const row = byId.get(t.id);
      return row && row.version === FEATURE_VERSION && currentChecksComplete(parsed<Track>(row.payload), parsed<AnalysisChecks>(row.checks));
    });
    const settled = candidates.every((t) => {
      const row = byId.get(t.id);
      return row && row.version === FEATURE_VERSION && (currentChecksComplete(parsed<Track>(row.payload), parsed<AnalysisChecks>(row.checks)) || hasBlockedCheck(row.blocked) || row.attempts >= 3);
    });
    if (settled && reference) {
      const tracks = completed.flatMap((seed) => {
        const row = byId.get(seed.id);
        return row ? [{ ...parsed<Track>(row.payload), relatedRank: seed.relatedRank, playlist: seed.playlist }] : [];
      }).sort((a, b) => a.id.localeCompare(b.id, "en"));
      const publish = await db.rpc("songmatch_publish", { key, token, scoring: SCORING_VERSION,
        contents: json({ reference: reference.track, candidates: tracks }) });
      assertOk(publish.error);
      // Retryable exclusions stay in feature storage; a later refresh can create a new immutable revision.
    } else if (settled) {
      const done = await db.from("song_discovery").update({ status: "ready", progress: 100, updated_at: now() }).eq("discovery_key", key);
      assertOk(done.error);
    } else {
      const pct = Math.min(99, Math.round(10 + 89 * completed.length / candidates.length));
      const nextTimes = pending.map((t) => byId.get(t.id)?.retry_at).filter((t): t is string => !!t);
      const readyWork = pending.some((t) => !byId.get(t.id) || due(byId.get(t.id)?.retry_at ?? now()));
      const retryAt = readyWork ? now() : nextTimes.sort()[0] ?? now();
      // Searches that keep finishing songs get a fresh tick budget, so long searches finish instead of stalling.
      const advanced = pct > (job.progress ?? 0);
      const outOfTicks = job.remaining_ticks <= 1 && !advanced;
      const progress = await db.from("song_discovery").update({ progress: pct, status: outOfTicks ? "paused" : "running", retry_at: retryAt,
        ...(advanced ? { remaining_ticks: 64, attempts: 0 } : {}) }).eq("discovery_key", key);
      assertOk(progress.error);
    }
  } catch (error) {
    console.error("Shared discovery tick failed", error instanceof GatewayError ? { code: error.code, outcome: error.outcome, ids: error.ids } : String(error));
    const failure = error instanceof GatewayError ? processingFailure(error) : null;
    if (failure?.kind === "cooldown") {
      // Not started: defer all shared work until the provider window passes, then resume via bounded wakes.
      const until = new Date(Date.now() + failure.ms).toISOString();
      const cooled = await db.from("song_processing_control").update({ cooldown_until: until }).eq("singleton", true);
      assertOk(cooled.error);
      const jobs = await db.from("song_discovery").update({ status: "retry", retry_at: until }).in("status", ["queued", "running", "retry"]);
      assertOk(jobs.error);
    } else if (error instanceof GatewayError || error instanceof ProcessingPaused) {
      // Unknown inference outcomes and denials are never automatically replayed.
      const detail = error instanceof GatewayError
        ? { code: error.code, outcome: error.outcome, recovery: error.recovery?.action ?? null, ids: error.ids ?? null, at: now() }
        : { code: "processing_paused", at: now() };
      const paused = await db.from("song_processing_control").update({ paused_reason: detail.code, paused_detail: json(detail) }).eq("singleton", true);
      assertOk(paused.error);
      const jobs = await db.from("song_discovery").update({ status: "paused" }).in("status", ["queued", "running", "retry"]);
      assertOk(jobs.error);
    } else if (key) {
      const request = await db.from("song_discovery").select("attempts,remaining_ticks").eq("discovery_key", key).single();
      const attempts = (request.data?.attempts ?? 0) + 1;
      const failed = await db.from("song_discovery").update({ status: attempts >= 3 || (request.data?.remaining_ticks ?? 0) < 1 ? "paused" : "retry",
        attempts, retry_at: new Date(Date.now() + 4000 * attempts).toISOString() }).eq("discovery_key", key);
      assertOk(failed.error);
    }
  } finally {
    const released = await db.rpc("songmatch_release", { token });
    assertOk(released.error);
    // songmatch_wake debounces callbacks within 2s of last_wake; only wait the remainder on very fast ticks.
    const wait = 2100 - (Date.now() - started);
    if (wait > 0) await pause(wait);
    const wake = await db.rpc("songmatch_wake");
    assertOk(wake.error);
  }
}

export async function runDiscoveryBackground(request: Request) {
  const extended = request as Request & { waitUntil?: (task: Promise<unknown>) => void };
  if (extended.waitUntil) { extended.waitUntil(processDiscoveryTick()); return; }
  const host = new URL(request.url).hostname;
  if (host === "localhost" || host === "127.0.0.1") {
    // Local preview cannot receive database webhooks; durable state still lives in the same queue.
    const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
    void (async () => {
      for (let i = 0; i < 64; i++) {
        await processDiscoveryTick();
        const pending = await db.from("song_discovery").select("discovery_key", { count: "exact", head: true }).in("status", ["queued", "running", "retry"]).gt("remaining_ticks", 0);
        assertOk(pending.error);
        if (!pending.count) return;
      }
    })().catch((error) => console.error("Preview discovery processor stopped", String(error)));
    return;
  }
  // If a host supplies no execution context, keep the invocation alive rather than abandon the lease.
  await processDiscoveryTick();
}
/**
 * Owner-only recovery after fixing the cause of a pause (credits, access, configuration).
 * Confirms the lyric model is available to this workspace first; declined song checks stay blocked.
 */
export async function recoverProcessing() {
  const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
  const control = await db.from("song_processing_control").select("paused_reason,paused_detail,cooldown_until").eq("singleton", true).single();
  assertOk(control.error);
  if (!control.data) throw new Error("Processing settings unavailable");
  if (!control.data.paused_reason && !control.data.cooldown_until) return { recovered: false, reason: "not_paused" as const };
  const models = await listModels();
  const available = models.workspace_models === "included" && models.data.some((m) => m.id === "openai/gpt-6-astra");
  if (!available) return { recovered: false, reason: "model_unavailable" as const, pause: control.data.paused_detail };
  const cleared = await db.from("song_processing_control").update({ paused_reason: null, paused_detail: null, cooldown_until: null, rate_failures: 0 }).eq("singleton", true);
  assertOk(cleared.error);
  const jobs = await db.from("song_discovery").update({ status: "retry", remaining_ticks: 64, attempts: 0, retry_at: now(), updated_at: now() })
    .in("status", ["paused", "queued", "running", "retry"]).select("discovery_key");
  assertOk(jobs.error);
  const wake = await db.rpc("songmatch_wake");
  assertOk(wake.error);
  return { recovered: true, resumedSearches: jobs.data?.length ?? 0, previousPause: control.data.paused_detail };
}
