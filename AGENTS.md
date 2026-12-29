<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.
<!-- LOVABLE:END -->

- SongMatch UI only talks to `MusicDataSource` in src/lib/songmatch/data-source.ts; it is backed by the live Deezer catalog via server functions in catalog.functions.ts (Deezer calls live in deezer.server.ts) so components never call external APIs directly.
- Product name lives only in src/lib/songmatch/brand.ts so it can be renamed in one place.
- Preview playback lives in src/lib/songmatch/player.ts (single global audio, one preview at a time); previews and streaming links resolve via MusicDataSource. The app has no fake or sample songs; unknown details are shown as unknown, never invented.
- Lyrics (LRCLIB) and instrument credits (MusicBrainz, 1 req/s) are fetched server-side in open-data.server.ts; lyrics are read by an AI model (Lovable AI Gateway, ai-lyrics.server.ts) for any language and metaphors, with the word list as fallback; only theme/mood labels and a short "about" line leave the server, never lyric text, to respect lyric copyright.
- Similarity is song-to-song across Theme, Genre and Musical composition only; artist links (related artists, playlists) are used to find candidates, never to score them. The "More from this artist" row reuses the same scoring with no artist boost.
- Previews come from Deezer first; only when Deezer has none, apple.server.ts looks up the exact same song/artist on Apple's iTunes Search API, and `previewSource` names the provider in the UI.
- Musical composition weighs preview-scanned sound texture (45%) and instruments (35%) over a broad tempo pocket (20%, catalog BPM or preview-measured) and a preview key/harmony pitch fingerprint (20%, works when single chords are unclear); chords add a little and loudness is only a tie-breaker, because overall sound matters more than exact key/BPM.
- Preview-derived analysis (chords, sound texture) feeds scoring only and is never shown as its own labelled section in the UI; cards display instrument credits from sourced catalog data alone and stay silent when there are none.
- Genre similarity is hierarchical (genre-profile.ts + genre-taxonomy.ts): Deezer genre is broad evidence capped at 50% alone; MusicBrainz community tags (track over artist) supply specific styles, labelled unofficial; no AI guessing from title/artist.
- Discovery uses backend-owned, immutable snapshots keyed by reference, normalized genre selection and scoring version; the UI pins a revision and ranks those frozen inputs so device decoding and local analysis caches cannot change membership or scores.
- Genre filters keep the base snapshot visible and merge only completed expansions for genres the reference lacks.
- Lyric refusals block only that song; not-started rate limits set a shared cooldown; other Gateway failures pause until owner recovery (secret-auth recover route), never auto-replayed.
- Backend preview analysis injects a statically bundled mpg123 WASM module and uses deterministic 22.05kHz mono samples for both analysers; runtime WASM compilation is prohibited by hosting.
- The database holds catalog upserts, masked feature vectors, completed checks, retry state and a single-flight processing lease; bounded authenticated webhook ticks wake only while work remains, so completed analysis is reused and idle processing stops.
- Public discovery inputs accept only catalog IDs and bounded genres; processor credentials/settings and feature writes stay server-only, so browser-submitted analysis cannot become trusted snapshot data.
- Temporary failures remain retryable and excluded from immutable published snapshots; only definitive checked data is ranked, and copyright-sensitive lyrics/audio remain transient.
- Reusable per-song analysis (lyric theme labels, style tags, preview scans) is shared across visitors in the Lovable Cloud `song_analysis` table via analysis-cache.server.ts (no public access rule; read and written only with the server admin client); only definitive results are stored (never temporary failures), and match scores are never stored because they are recalculated for every search. Bump its VERSION when the lyric/style analysers change; preview scans missing a newer field are treated as outdated on read (isCurrentScan) and rescanned, so lyric/style rows aren't thrown away.
- Missing data is left out of a match, never scored as 0; weightedScore scales the result by evidence (broad-only genre and tempo-only composition count as thin) so thinly compared songs, or songs missing a whole category, can't outrank fully compared ones. The UI never shows wording that reveals unprocessed or unknown analysis.
- Production build keeps `.wasm?module` external in the ssr pass; nitro bundles it as a precompiled module (unwasm there broke it).
- Filters sheet edits apply only on "Apply filters" (sort stays instant); instrument presence includes drums with a strict gap (presenceMatch).
- Use currentChecksComplete for discovery eligibility and publication so older sound scans cannot enter new-scoring snapshots.
- Candidate refreshes search plain artist names and the reference title, filter by known performer IDs, and retain full version titles; fielded artist queries fail across scripts and short titles erase remixes. Versions receive no score boost.
- Account-level AI outages (credits, access) make lyric reading fall back to the word list for 10 minutes instead of pausing all matching, so one outage never stops every search.
- Already-analysed songs are indexed in Postgres (pgvector HNSW on `song_features.sound_vec`/`theme_vec`, filled by the `songmatch_embed` trigger, so the embedding formula lives only in SQL); `songmatch_neighbors` feeds `withLibraryPicks`, which adds the nearest fully checked stored songs to live candidates for selection only — no score boost, and missing evidence stays NULL, never a zero vector.
- The daily warm-up is a reference-less `warm:` row on the same `song_discovery` queue (queued by the cron-authenticated warmup route, list gathered inside the tick); it only fills `song_features`, publishes no snapshot and yields to visitor searches, so there is one processor and one lease.
