# Roadmap

- [ ] Fix artist-profile split (same performer under two catalog profiles, e.g. LBI / LBI利比) so their songs reach each other's candidate pool
- [ ] Every candidate fully analysed before ranking; temporary failures retried; unfinished songs not ranked as if complete
- [ ] Remove wording that reveals unprocessed/inaccurate data ("no clear theme", "still being estimated", "took too long")
- [ ] Missing data never scored as a mismatch; dimensions without data left out with a small confidence shrink
- [ ] Shared analysis cache in Lovable Cloud (lyric readings, style tags, preview scans); matches recalculated per search
- [ ] Validation case: 烂片剧情 and 跳楼机 rank among each other's strongest matches
- [ ] Tests: accuracy, missing data, slow responses; full-flow browser check
