# Shared song matching across devices

## Outcome
Every device searching the same song with the same priorities, filters, sort order and result revision receives the same ordered list and percentages. Audio playback remains on the device; analysis moves to the backend.

## What changes
1. **One shared song list.** Store a versioned discovery snapshot for each reference song and normalized extra-genre selection. Freeze the reference, candidate records and completed analysis together, not just candidate IDs. Match scores are still recalculated for each search.
2. **Incremental storage.** Upsert real catalog records by track ID. Compute reusable theme, genre and sound feature vectors only for new records, changed source inputs, outdated analyser versions or checks awaiting a retry. Existing valid features are reused across visitors and reference songs.
3. **Backend audio analysis.** Decode the preview once on the backend and feed the same mono samples into the existing chord, texture, tempo and harmony analysers. Verify a bundled edge-compatible MP3/WASM decoder in the deployed runtime before replacing browser scans. Do not substitute browser scans if backend decoding temporarily fails.
4. **Durable processing.** Track work and progress in the database. Concurrent visitors share the same job rather than duplicating analysis. Processing survives a visitor closing the page, with bounded batches, recoverable leases and delayed retries. Wake work on enqueue; retry scheduling stops when the queue drains.
5. **Stable presentation.** Keep the progress bar while the first snapshot is prepared. Publish a snapshot atomically only after all checks settle; only fully checked songs are included. Temporary failures remain retryable, never become fake missing-data answers. Later successful retries create a new snapshot, not a silently changing visible ranking.
6. **New releases.** On a new search, refresh stale catalog discovery in the background, upsert newly discovered songs and analyse only their missing features. Keep serving the last ready snapshot until its replacement is ready. This is on-demand discovery, not an exhaustive feed of every worldwide release.

## Preserved rules
- No fake songs, artist scoring boosts or invented metadata.
- Missing evidence is excluded from scoring, not counted as a mismatch.
- Lyrics remain server-side and transient; store theme labels and derived features, not copyrighted lyric text or preview audio.
- Keep Theme, Genre and Musical Composition separate; use existing interpretable feature vectors rather than introducing unrelated text embeddings that could change sound matching.
- Filters remain immediate against the active snapshot; expanding genres requests the corresponding shared snapshot.
- Recent searches and saved songs remain device-local; this change does not add accounts or synchronize personal settings.

## Technical approach
- Preserve `MusicDataSource` as the only UI access layer. Add server-function wrappers for discovery/progress reads; use server-only helpers for processing and scoring.
- Extend the existing analysis storage with trusted backend provenance, input fingerprints, per-check versions and retry state; do not let older browser-submitted scans overwrite trusted results.
- Add catalog records, durable processing jobs and immutable discovery revisions. Use unique keys plus `INSERT ... ON CONFLICT`, transactional job claims and atomic snapshot publication to avoid races. Store feature vectors with evidence masks so absent values never become zero-valued evidence.
- Public reads project safe fields only; database writes and processor callbacks are server-controlled. Every new table receives explicit grants and RLS. Expose no unrestricted client-authored analysis or arbitrary audio URL fetching.
- Backend fetches use catalog-resolved preview URLs with provider allowlists, redirect validation, size/time limits and bounded concurrency. Apply shared provider pacing across processing jobs, not only per-process queues.
- Recompute match scores from immutable snapshot inputs and the requested weights, with deterministic track-ID tie-breaking. Include snapshot and scoring versions in responses and shared URLs so an older open device and a refreshed device can compare the same revision.
- Use database webhook wake-up and authenticated TanStack processing routes for durable work; no in-memory-only queue or permanent polling loop.

## Verification
- Assert the same ordered IDs and exact percentages across two clean browser contexts and desktop/mobile views for About You, Born This Way and the two LBI songs.
- Confirm 烂片剧情 and 跳楼机 remain among each other's strongest supported matches.
- Test simultaneous first searches, lease expiry, slow/failed lyrics, decode failures, absent previews, stale analysis and atomic publication.
- Assert unchanged records cause no new feature computation; new or changed records compute only required features.
- Verify a repeat search reads the ready snapshot without repeating analysis, and a refresh adds new songs without reshuffling an already displayed revision.
- Verify backend decoder and processor behavior in the published runtime before claiming cross-device parity. Publish the matching frontend and backend version together; existing live code will not change until publication.

## Delivery sequence
Implement and validate the backend decoder and storage first, then durable processing and snapshots, then replace the browser pipeline and test the full flow. If the edge decoder cannot pass runtime verification, stop that switch and report the external audio-processing requirement rather than shipping a device-dependent fallback.