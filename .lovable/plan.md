# Safe recovery for shared song matching

## Confirmed issue
A single lyric refusal currently sets a permanent system-wide pause. All Gateway errors take the same path, including rate limits. Searches created during a pause can keep loading, and Retry cannot restart them. No existing recovery action clears the pause.

Genre filtering has been fixed separately and verified on phone and desktop screens, including saved-filter reloads. That change does not alter pause handling.

## Proposed changes
1. **Isolate song-specific failures.** Record lyric refusals as blocked checks on that song, stop replaying that reading, and exclude the song from published results. Other songs and searches continue. Do not invent a theme or mark an unfinished check complete. If the reference itself is blocked, end that search with the existing safe error state.
2. **Defer safe rate-limited work.** After the SDK's retries are exhausted, persist a shared cooldown honoring Retry-After. Resume only requests known not to have started, using bounded wake-ups rather than immediate retries. Unknown outcomes stay blocked pending inspection.
3. **Keep mandatory pauses.** Credit, access, configuration and provider-policy failures still pause scheduled and queued generation. Do not bypass denials, switch models, or automatically replay uncertain requests.
4. **Provide controlled recovery.** Add a server-only, authenticated owner recovery operation. Recovery verifies the underlying credit/access/configuration remedy; uncertain requests require log inspection and an explicit authorized new attempt. Preserve blocked song checks when restoring eligible jobs. Public Retry must never clear a global denial or spending pause.
5. **End loading during a pause.** New searches and paused searches return a safe unavailable state instead of polling forever. Completed snapshots remain available.

## Technical details
- Add durable per-check blocking/recovery metadata and shared cooldown state through an additive Lovable Cloud migration; keep all control and feature writes service-only.
- Classify errors using the installed SDK's code, outcome, recovery and request IDs. Preserve existing models, streaming, request fields and SDK retry behavior.
- Separate song refusal from global provider denial in `aiReadLyrics`, `analyseTrack` and `processDiscoveryTick`; leave missing-data scoring and immutable snapshots unchanged.
- Authorize recovery at the server boundary using verified ownership, never client storage or public input. Establish the owner authorization mechanism before exposing the action.
- Do not automatically clear existing `processing_paused` records: inspect their origin first so legacy denials are not unintentionally replayed.

## Verification
- Tests: one refused candidate cannot pause unrelated jobs; refused checks are never ranked or automatically replayed; a blocked reference ends cleanly.
- Tests: safe rate limits honor the cooldown; unknown outcomes and permanent denials never resume automatically; public Retry cannot clear a pause.
- Tests and live checks: owner recovery after a verified remedy, new searches during pauses, interrupted work, completed snapshots retained, and both required LBI rankings.
- Verify the authenticated callback on the published site after publication; preview checks alone cannot establish deployed wake-up behavior.