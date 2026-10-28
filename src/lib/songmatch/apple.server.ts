/** Fallback 30s previews from Apple's public iTunes Search API (no key). Used only when Deezer has none. */
const cache = new Map<string, Promise<string | null>>();
const norm = (s: string) => s.toLowerCase().normalize("NFKD").replace(/\(.*?\)|\[.*?\]/g, "").replace(/[^\p{L}\p{N}]+/gu, " ").trim();

// iTunes allows roughly 20 requests/minute per IP; keep a gentle pace.
let nextSlot = 0;
function slot(): Promise<void> {
  const now = Date.now();
  const at = Math.max(now, nextSlot);
  nextSlot = at + 250;
  return at > now ? new Promise((r) => setTimeout(r, at - now)) : Promise.resolve();
}

async function lookup(title: string, artist: string): Promise<string | null> {
  await slot();
  try {
    const q = encodeURIComponent(`${title} ${artist}`);
    const res = await fetch(`https://itunes.apple.com/search?term=${q}&entity=song&limit=5`, { signal: AbortSignal.timeout(8000) });
    if (!res.ok) return null;
    const json = (await res.json()) as { results?: { trackName?: string; artistName?: string; previewUrl?: string }[] };
    const t = norm(title), a = norm(artist);
    // Only accept the exact song by the same artist — never a different song's clip.
    const hit = (json.results ?? []).find((r) => r.previewUrl && norm(r.trackName ?? "") === t && norm(r.artistName ?? "").includes(a));
    return hit?.previewUrl ?? null;
  } catch {
    return null;
  }
}

export function applePreview(title: string, artist: string): Promise<string | null> {
  const key = `${norm(title)}|${norm(artist)}`;
  let p = cache.get(key);
  if (!p) {
    p = lookup(title, artist);
    cache.set(key, p);
    if (cache.size > 3000) cache.delete(cache.keys().next().value as string);
  }
  return p;
}
