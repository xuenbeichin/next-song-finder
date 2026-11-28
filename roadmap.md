# Roadmap

- [ ] Move preview analysis and discovery orchestration to the backend with durable, shared snapshots
- [ ] Incrementally upsert catalog records and versioned feature vectors; reuse unchanged analysis
- [ ] Verify identical cross-device rankings, concurrent searches, retries and new-song refreshes

- [x] Fix artist-profile split (same performer under two catalog profiles, e.g. LBI / LBI利比) so their songs reach each other's candidate pool
- [x] Every candidate fully analysed before ranking; temporary failures retried; unfinished songs not ranked as if complete
- [x] Remove wording that reveals unprocessed/inaccurate data ("no clear theme", "still being estimated", "took too long")
- [x] Missing data never scored as a mismatch; thin evidence ranks lower
- [x] Shared analysis cache in Lovable Cloud (lyric readings, style tags, preview scans); matches recalculated per search
- [x] Validation case: 烂片剧情 and 跳楼机 rank among each other's strongest matches
- [x] Tests: accuracy, missing data, slow responses; full-flow browser check
