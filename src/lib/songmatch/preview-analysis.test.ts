import { describe, expect, it, vi } from "vitest";
vi.mock("./decoder/mpg123.wasm?module", () => ({ default: {} }));
vi.mock("mpg123-decoder", () => ({ MPEGDecoder: class {} }));
import { allowedPreview, monoSamples, previewAnalysis, PREVIEW_LIMIT } from "./preview-analysis.server";
import type { Track } from "./types";

describe("backend preview analysis", () => {
  it("only downloads trusted provider URLs, never private or arbitrary hosts", () => {
    expect(allowedPreview("https://cdnt-preview.dzcdn.net/a.mp3")).toBe(true);
    expect(allowedPreview("https://audio-ssl.itunes.apple.com/a.mp3")).toBe(true);
    for (const url of ["http://localhost/a", "https://127.0.0.1/a", "https://dzcdn.net.evil.test/a", "https://user:pass@cdnt-preview.dzcdn.net/a"]) expect(allowedPreview(url)).toBe(false);
    expect(PREVIEW_LIMIT).toBe(3145728);
  });
  it("uses the same deterministic mono samples for every device", () => {
    const channels = [new Float32Array([1, 0, -1, 0]), new Float32Array([0, 0, 0, 0])];
    expect([...monoSamples(channels, 44100)]).toEqual([0.5, -0.5]);
  });
  it("a catalog song without a preview finishes with genuinely absent sound", async () => {
    const song: Track = { id: "1", title: "Song", artist: "Artist", artistId: "2", genres: [], popularity: 0, links: {} };
    expect(await previewAnalysis(song)).toEqual({ chords: { status: "unavailable" }, timbre: { status: "unavailable" } });
  });
  it("a failed preview download remains a failure, never a definitive absence", async () => {
    const song: Track = { id: "1", title: "Song", artist: "Artist", artistId: "2", genres: [], popularity: 0, links: {}, previewUrl: "https://127.0.0.1/a" };
    await expect(previewAnalysis(song)).rejects.toThrow("Untrusted preview location");
  });
});