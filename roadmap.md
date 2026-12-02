# Roadmap

- [x] Fix plain-name artist discovery and include reference remixes without ranking boosts — 77 tests passed
- [x] Reset Jumping Machine discovery and verify 烂片剧情 and remix inclusion — desktop/phone: 烂片剧情 #2 (73%); WUKONG remix in More from LBI (41%), missing lyric evidence; no forced #1

- [x] Chorus-weighted detailed sound scan and listener-paired candidate discovery
- [x] Reject outdated sound scans throughout queue selection and snapshot publication
- [ ] Fresh About You end-to-end ranking check — search stalled; deployed processor still runs the previous scanner

- [x] Fix monitoring report: genre selection hides completed matches — 21 tests and phone/desktop filter/reload checks passed
- [x] Fix monitoring report: one lyric refusal pauses all matching — scoped blocks, cooldowns, owner recovery; pause/recover tested live

- [x] Backend preview analysis, database leases, bounded processing and immutable shared snapshots
- [x] Incremental catalog upserts and versioned masked feature vectors; unchanged checks reused
- [x] About You desktop/mobile parity and 62 tests, including LBI accuracy, missing data and retries
- [ ] Verify the deployed processor callback, interrupted-job recovery and new-song refreshes — requires publication of this code
- [ ] Complete fresh Born This Way and both LBI full-flow device comparisons — requires completed shared snapshots

- [x] Fix artist-profile split (same performer under two catalog profiles, e.g. LBI / LBI利比) so their songs reach each other's candidate pool
- [x] Every candidate fully analysed before ranking; temporary failures retried; unfinished songs not ranked as if complete
- [x] Remove wording that reveals unprocessed/inaccurate data ("no clear theme", "still being estimated", "took too long")
- [x] Missing data never scored as a mismatch; thin evidence ranks lower
- [x] Shared analysis cache in Lovable Cloud (lyric readings, style tags, preview scans); matches recalculated per search
- [x] Validation case: 烂片剧情 and 跳楼机 rank among each other's strongest matches
- [x] Tests: accuracy, missing data, slow responses; full-flow browser check
