# songmatch analysis rules

- Candidate search treats artist profiles whose names differ only by an added other-script translation (e.g. "LBI" / "LBI利比") as the same performer (isAliasName in deezer.server.ts).
- Style tags use MusicBrainz search with ~20 ISRCs/artist ids per request (styleTagsBatch) to respect its 1 req/s limit; previews are downloaded once and shared by the chord and sound scans (preview-audio.ts); LRCLIB lookups honour Retry-After and the AI lyric reading runs outside the LRCLIB queue.
- Unlisted Deezer albums don't throw in enrich(); song-level pauses re-queue on revisit, system pauses wait for owner recovery.
- Sound scans weight the loudest ~10s (chorus) 65%; scans lacking `spectrum` are redone (isCurrentSound). Whole-clip averages made songs alike.
- ListenBrainz listener-paired songs join candidates (≤3/artist, exact matches, no boost).
- Sound scans always fetch a freshly signed preview link (stored links expire); an AI lyric reply that isn't valid JSON counts as a definitive refusal (word list or missing lyrics), never a retry.
- Same-language filtering is a display filter (language.ts), not a score; unknown languages and the reference artist are kept, and an artist with any CJK-script song counts as that language.
- Candidate search also searches the reference artist's profiles by name, because their top-songs list sometimes comes back short.
