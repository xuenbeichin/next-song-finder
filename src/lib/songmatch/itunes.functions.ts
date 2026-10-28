import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

export interface ItunesMatch {
  artworkUrl: string | null;
  previewUrl: string | null;
  trackUrl: string | null;
}

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");

/** Looks up a song in Apple's public iTunes Search API (no key needed). */
export const lookupItunes = createServerFn({ method: "GET" })
  .inputValidator((d) => z.object({ title: z.string().min(1).max(200), artist: z.string().min(1).max(200) }).parse(d))
  .handler(async ({ data }): Promise<ItunesMatch | null> => {
    const term = encodeURIComponent(`${data.artist} ${data.title}`);
    try {
      const res = await fetch(`https://itunes.apple.com/search?term=${term}&entity=song&limit=10`);
      if (!res.ok) {
        console.error(`iTunes lookup failed [${res.status}]`);
        return null;
      }
      const json = (await res.json()) as { results?: Array<Record<string, string>> };
      const results = json.results ?? [];
      const a = norm(data.artist), t = norm(data.title);
      const hit =
        results.find((r) => norm(r["artistName"] ?? "").includes(a) && norm(r["trackName"] ?? "").startsWith(t)) ??
        results.find((r) => norm(r["artistName"] ?? "").includes(a));
      if (!hit) return null;
      const art = hit["artworkUrl100"];
      return {
        artworkUrl: art ? art.replace("100x100bb", "600x600bb") : null,
        previewUrl: hit["previewUrl"] ?? null,
        trackUrl: hit["trackViewUrl"] ?? null,
      };
    } catch (e) {
      console.error("iTunes lookup error", e);
      return null;
    }
  });
