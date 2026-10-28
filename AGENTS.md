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

- SongMatch UI only talks to `MusicDataSource` in src/lib/songmatch/data-source.ts; swap the mock for a real catalog/audio-feature API there so components stay unchanged.
- Product name lives only in src/lib/songmatch/brand.ts so it can be renamed in one place.
- Preview playback lives in src/lib/songmatch/player.ts (single global audio, one preview at a time); previews and streaming links resolve via MusicDataSource so real APIs can replace the demo tones/search links. Sample data must never be labelled "verified".
