import { CATALOG } from "./catalog";
import type { Track } from "./types";

export interface ResolvedPreview {
  url: string;
  /** true when the audio is a placeholder rather than the real song */
  demo: boolean;
  /** true only when a connected, reliable source confirmed this is the song's preview */
  verified: boolean;
}

/**
 * Swap this implementation for a real catalog / audio-feature / preview /
 * streaming-link API later. The UI only talks to this interface.
 */
export interface MusicDataSource {
  readonly isSample: boolean;
  searchTracks(query: string): Track[];
  closeMatches(query: string): Track[];
  getTrack(id: string): Track | undefined;
  getCandidates(ref: Track): Promise<Track[]>;
  randomTrack(excludeId?: string): Track;
  /** Resolve playable preview audio, or null when none exists. */
  resolvePreview(track: Track): Promise<ResolvedPreview | null>;
}

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9 ]/g, "").trim();
const bigrams = (s: string) => {
  const out = new Set<string>();
  for (let i = 0; i < s.length - 1; i++) out.add(s.slice(i, i + 2));
  return out;
};
const dice = (a: string, b: string) => {
  const A = bigrams(a), B = bigrams(b);
  if (!A.size || !B.size) return 0;
  let n = 0;
  A.forEach((x) => B.has(x) && n++);
  return (2 * n) / (A.size + B.size);
};

const toneCache = new Map<string, string>();

export const mockDataSource: MusicDataSource = {
  isSample: true,
  searchTracks(query) {
    const q = norm(query);
    if (!q) return [];
    const words = q.split(/\s+/);
    return CATALOG.filter((t) => {
      const hay = norm(`${t.title} ${t.artist} ${t.album ?? ""}`);
      return words.every((w) => hay.includes(w));
    }).slice(0, 6);
  },
  closeMatches(query) {
    const q = norm(query);
    return [...CATALOG]
      .map((t) => ({ t, s: Math.max(dice(q, norm(t.title)), dice(q, norm(t.artist)), dice(q, norm(`${t.title} ${t.artist}`))) }))
      .sort((a, b) => b.s - a.s)
      .slice(0, 4)
      .map((x) => x.t);
  },
  getTrack: (id) => CATALOG.find((t) => t.id === id),
  async getCandidates() {
    await new Promise((r) => setTimeout(r, 450));
    return CATALOG;
  },
  randomTrack(excludeId) {
    const pool = CATALOG.filter((t) => t.id !== excludeId);
    return pool[Math.floor(Math.random() * pool.length)] ?? CATALOG[0]!;
  },
  async resolvePreview(track) {
    // Real 30s preview from Apple's public catalog when the song is found there.
    if (!track.fictional) {
      const { getItunes } = await import("./itunes");
      const m = await getItunes(track);
      if (m?.previewUrl) return { url: m.previewUrl, demo: false, verified: false };
    }
    const p = track.preview;
    if (!p) return null;
    if (p.kind === "url") return { url: p.url, demo: false, verified: p.verified };
    let url = toneCache.get(track.id);
    if (!url) {
      await new Promise((r) => setTimeout(r, 250));
      const { synthesizeDemoTone } = await import("./demo-tone");
      url = URL.createObjectURL(synthesizeDemoTone(track));
      toneCache.set(track.id, url);
    }
    return { url, demo: true, verified: false };
  },
};

export const dataSource: MusicDataSource = mockDataSource;
