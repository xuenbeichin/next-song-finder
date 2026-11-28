# Backend MP3 decoder

`mpg123.wasm` is the unchanged WASM module shipped inside `mpg123-decoder@1.0.3`, extracted at development time to permit static module imports on the Worker host. The npm package supplies its JavaScript bindings and retains its upstream license notices. No runtime compilation, native binary or subprocess is needed.

Regenerate after updating the decoder package with `bun run scripts/extract-mp3-decoder.mjs`. Keep the library and extracted module versions in sync, and bump the feature version when decoded analysis changes.