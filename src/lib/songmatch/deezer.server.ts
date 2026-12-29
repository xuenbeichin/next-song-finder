import type { Track } from "./types";
import { applePreview } from "./apple.server";
import { providerPace } from "./provider-pacing.server";
import { listenerSimilar } from "./open-data.server";

const API = "https://api.deezer.com";
type J = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

const cache = new Map<string, Promise<J | null>>();

// Deezer allows ~50 requests per 5 seconds; space requests out to stay under it.
let nextSlot = 0;
function slot(): Promise<void> {
  const now = Date.now();
  const at = Math.max(now, nextSlot);
  nextSlot = at + 115;
  return at > now ? new Promise((r) => setTimeout(r, at - now)) : Promise.resolve();
}

async function get(path: string, attempt = 0): Promise<J | null> {
  await slot();
  await providerPace("catalog", 115);
  try {
    const res = await fetch(`${API}${path}`, { headers: { Accept: "application/json", "Accept-Language": "en" }, signal: AbortSignal.timeout(12000) });
    if (!res.ok) {
      console.error(`Catalog request failed [${res.status}] ${path}`);
      return null;
    }
    const json = (await res.json()) as J;
    if (json["error"]) {
      // code 4 = rate limit; back off and retry
      if (json["error"].code === 4 && attempt < 3) {
        await new Promise((r) => setTimeout(r, 2500 * (attempt + 1)));
        return get(path, attempt + 1);
      }
      console.error(`Catalog error ${path}`, json["error"]);
      return null;
    }
    return json;
  } catch (e) {
    console.error(`Catalog fetch error ${path}`, e);
    return null;
  }
}

function cached(path: string) {
  let p = cache.get(path);
  if (!p) {
    p = get(path).then((r) => { if (!r) cache.delete(path); return r; });
    cache.set(path, p);
    if (cache.size > 2000) cache.delete(cache.keys().next().value as string);
  }
  return p;
}

async function pool<T, R>(items: T[], n: number, fn: (t: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let i = 0;
  await Promise.all(Array.from({ length: Math.min(n, items.length) }, async () => {
    while (i < items.length) { const k = i++; out[k] = await fn(items[k]!); }
  }));
  return out;
}

const popularityFromRank = (rank: number) =>
  Math.max(0, Math.min(100, Math.round(((Math.log10(Math.max(1, rank)) - 4) / 2.1) * 100)));

const enc = encodeURIComponent;

/** Basic track from any Deezer track object (search/top/chart). */
export function toTrack(t: J): Track {
  const q = `${t["title"]} ${t["artist"]?.name ?? ""}`;
  return {
    id: String(t["id"]),
    // The full catalog title retains remix/version identifiers; title_short can erase them.
    title: t["title"] || t["title_short"],
    artist: t["artist"]?.name ?? "Unknown artist",
    artistId: String(t["artist"]?.id ?? ""),
    album: t["album"]?.title,
    albumId: t["album"]?.id ? String(t["album"].id) : undefined,
    genres: [],
    popularity: popularityFromRank(Number(t["rank"] ?? 0)),
    artworkUrl: t["album"]?.cover_xl || t["album"]?.cover_big || undefined,
    previewUrl: t["preview"] || undefined,
    previewSource: t["preview"] ? "Deezer" : undefined,
    durationSec: t["duration"] ? Number(t["duration"]) : undefined,
    bpm: t["bpm"] ? Number(t["bpm"]) : undefined,
    gain: typeof t["gain"] === "number" ? t["gain"] : undefined,
    year: t["release_date"] ? Number(String(t["release_date"]).slice(0, 4)) || undefined : undefined,
    isrc: t["isrc"] || undefined,
    links: {
      deezer: t["link"] || undefined,
      spotify: `https://open.spotify.com/search/${enc(q)}`,
      youtube: `https://www.youtube.com/results?search_query=${enc(q)}`,
      appleMusic: `https://music.apple.com/search?term=${enc(q)}`,
    },
  };
}

/** Adds tempo, loudness, release year and album genres. */
export async function enrich(t: Track): Promise<Track> {
  const [full, album] = await Promise.all([
    cached(`/track/${t.id}`),
    t.albumId ? cached(`/album/${t.albumId}`) : Promise.resolve(null),
  ]);
  // Unlisted albums are permanent catalog gaps, not outages: continue without album genres.
  if (!full) throw new Error("Song details temporarily unavailable");
  const base = full ? { ...toTrack(full), relatedRank: t.relatedRank, playlist: t.playlist } : t;
  const genres: string[] = (album?.["genres"]?.data ?? []).map((g: J) => String(g["name"]));
  const year = base.year ?? (album?.["release_date"] ? Number(String(album["release_date"]).slice(0, 4)) || undefined : undefined);
  const apple = base.previewUrl ? null : await applePreview(base.title, base.artist);
  const preview = apple ? { previewUrl: apple, previewSource: "Apple" as const } : {};
  return { ...base, ...preview, genres, year, lyrics: t.lyrics, popularity: t.popularity || base.popularity };
}

export async function search(q: string): Promise<Track[]> {
  const r = await get(`/search?q=${enc(q)}&limit=8`);
  return ((r?.["data"] ?? []) as J[]).map(toTrack);
}

export async function track(id: string): Promise<Track | null> {
  const r = await cached(`/track/${enc(id)}`);
  return r ? enrich(toTrack(r)) : null;
}

/** Live, freshly signed preview link (stored links expire after ~20 minutes). */
export async function freshPreview(id: string, title: string, artist: string): Promise<{ url: string; source: "Deezer" | "Apple" } | null> {
  const r = await get(`/track/${enc(id)}`).catch(() => null);
  const url = r?.["preview"] ? String(r["preview"]) : "";
  if (url) return { url, source: "Deezer" };
  const apple = await applePreview(title, artist).catch(() => null);
  return apple ? { url: apple, source: "Apple" } : null;
}

export async function chart(): Promise<Track[]> {
  const r = await cached(`/chart/0/tracks?limit=50`);
  return ((r?.["data"] ?? []) as J[]).map(toTrack);
}

/**
 * Today's popular and newly released songs for the daily warm-up, most prominent first:
 * the overall chart, songs from charting or featured albums released in the last 60 days, then each genre's chart.
 * Always read live, never from the in-memory cache.
 */
export async function warmupSources(): Promise<Track[][]> {
  const data = (r: J | null | undefined) => ((r?.["data"] ?? []) as J[]);
  const [top, featured, albums, genres] = await Promise.all([
    get(`/chart/0/tracks?limit=100`), get(`/editorial/0/releases?limit=30`), get(`/chart/0/albums?limit=50`), get(`/genre`),
  ]);
  const albumIds = [...new Set([...data(featured), ...data(albums)].map((a) => String(a["id"])))].slice(0, 40);
  const full = await pool(albumIds, 4, (id) => get(`/album/${enc(id)}`));
  const fresh = full.flatMap((a) => {
    if (!a || !(Date.now() - Date.parse(String(a["release_date"])) < 60 * 86400000)) return [];
    return data(a["tracks"] as J).slice(0, 4).map((t) => toTrack({ ...t, album: a }));
  });
  const genreIds = data(genres).map((g) => Number(g["id"])).filter((id) => id > 0).slice(0, 24);
  const charts = (await pool(genreIds, 4, (id) => get(`/chart/${id}/tracks?limit=50`))).map((c) => data(c).map(toTrack));
  // Take every genre's #1, then every #2, so no single genre fills the day.
  const mixed: Track[] = [];
  for (let i = 0; i < 50; i++) for (const list of charts) { const t = list[i]; if (t) mixed.push(t); }
  const lists = [data(top).map(toTrack), fresh, mixed];
  if (!lists.some((l) => l.length)) throw new Error("Charts temporarily unavailable");
  return lists;
}

// Playlist search words per lyric theme, used to find same-theme songs beyond the artist's circle.
const THEME_QUERY: Record<string, string> = {
  "Love & romance": "love songs", Heartbreak: "heartbreak", Loneliness: "sad songs", "Longing & memory": "nostalgia",
  "Self-doubt & struggle": "sad", "Party & nightlife": "party", "Confidence & success": "hype", Desire: "sensual",
  "Freedom & escape": "road trip", "Hope & healing": "uplifting", "Faith & spirituality": "spiritual",
  "Anger & conflict": "angry", "Death & mortality": "dark",
};

/** Songs from public playlists matching the reference's genre and lyric theme. */
async function themePlaylistTracks(ref: Track, extraGenres: string[]): Promise<Track[]> {
  const themes = ref.lyrics?.status === "found" ? ref.lyrics.themes : [];
  const word = THEME_QUERY[themes[0] ?? ""] ?? "";
  const genre = ref.genres[0] ?? "";
  const slowOrSad = (ref.durationSec ?? 0) > 300 || (ref.lyrics?.status === "found" && ref.lyrics.valence < 0) || (ref.bpm ?? 200) < 90;
  const queries = new Set<string>();
  if (/rock|metal/i.test(genre) && slowOrSad) queries.add("power ballads");
  if (genre && word) queries.add(`${genre} ${word}`);
  else if (genre) queries.add(`${genre} ${slowOrSad ? "ballads" : "classics"}`);
  // Songs sharing the title's key image (e.g. "rain"), via curated playlists like "Rain songs".
  const STOP = new Set(["the", "you", "your", "with", "love", "feat", "this", "that", "from", "version", "remaster", "live", "edit", "what", "when"]);
  const word0 = ref.title.toLowerCase().replace(/\(.*?\)/g, "").split(/[^\p{L}]+/u).filter((w) => w.length >= 4 && !STOP.has(w)).pop();
  if (word0) queries.add(`songs about ${word0}`);
  extraGenres.slice(0, 3).forEach((g) => queries.add(`${g} ${word || "essentials"}`));
  const found = await pool([...queries], 3, async (q) => {
    const r = await cached(`/search/playlist?q=${enc(q)}&limit=6`);
    const all = (r?.["data"] ?? []) as J[];
    // playlists titled exactly like the search come first
    const exact = (pl: J) => String(pl["title"]).toLowerCase().trim() === q.toLowerCase();
    const pls = [...all.filter(exact), ...all.filter((pl) => !exact(pl))].slice(0, 2);
    const lists = await pool(pls, 2, (pl) => cached(`/playlist/${pl["id"]}/tracks?limit=60`));
    return lists.map((l, k) => ((l?.["data"] ?? []) as J[]).map((t) => ({ ...toTrack(t), playlist: String(pls[k]!["title"]) })));
  }).then((x) => x.flat());
  // interleave so every query contributes
  const out: Track[] = [];
  const max = Math.max(0, ...found.map((f) => f.length));
  for (let i = 0; i < max; i++) found.forEach((f) => f[i] && out.push(f[i]!));
  return out;
}

/** Splits an artist name into its Latin and CJK parts, ignoring bracketed extras: "LBI利比（时柏尘）" -> lbi / 利比. */
export function nameParts(name: string) {
  const n = name.replace(/[（([【].*?[）)\]】]/g, "").normalize("NFKC").toLowerCase();
  const cjk = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/u;
  let latin = "", other = "";
  for (const ch of n) {
    if (cjk.test(ch)) other += ch;
    else if (/[\p{L}\p{N}]/u.test(ch)) latin += ch;
  }
  return { latin, cjk: other };
}

/**
 * Same performer, separate catalog profile: one name is the other with a translation in another script added
 * ("LBI" and "LBI利比"). Plain name clashes in one script ("Jay" vs "Jay Chou") never count.
 */
export function isAliasName(a: string, b: string): boolean {
  const x = nameParts(a), y = nameParts(b);
  const mixed = (x.latin && x.cjk) || (y.latin && y.cjk);
  if (!mixed) return false;
  const latinOk = x.latin && x.latin === y.latin && (x.cjk === y.cjk || !x.cjk || !y.cjk);
  const cjkOk = x.cjk && x.cjk === y.cjk && (x.latin === y.latin || !x.latin || !y.latin);
  return !!(latinOk || cjkOk);
}

/** Other catalog profiles of the reference artist (up to 3). */
async function aliasProfiles(name: string, artistId: string): Promise<J[]> {
  const { latin, cjk } = nameParts(name);
  const queries = [...new Set([name, latin && cjk ? latin : "", latin && cjk ? cjk : ""].filter((q) => q.length >= 2))].slice(0, 3);
  const found = await pool(queries, 3, (q) => cached(`/search/artist?q=${enc(q)}&limit=10`));
  const seen = new Set<string>([artistId]);
  const out: J[] = [];
  for (const r of found) for (const a of (r?.["data"] ?? []) as J[]) {
    const id = String(a["id"]);
    if (seen.has(id) || !isAliasName(name, String(a["name"]))) continue;
    seen.add(id);
    out.push(a);
  }
  return out.slice(0, 3);
}

const simple = (x: string) => x.toLowerCase().normalize("NFKD").replace(/\(.*?\)|\[.*?\]|feat\..*$/g, "").replace(/[^\p{L}\p{N}]+/gu, "");

/** Catalog matches for songs listeners pair with the reference; only exact title + artist matches are kept. */
async function listenerTracks(ref: Track): Promise<Track[]> {
  if (!ref.isrc) return [];
  const pairs = await listenerSimilar(ref.isrc);
  const found = await pool(pairs.slice(0, 16), 4, async (p) => {
    const r = await cached(`/search?q=${enc(`track:"${p.title}" artist:"${p.artist}"`)}&limit=5`);
    const hit = ((r?.["data"] ?? []) as J[]).find((t) => simple(String(t["title"])) === simple(p.title) &&
      (simple(String(t["artist"]?.["name"])) === simple(p.artist) || isAliasName(String(t["artist"]?.["name"]), p.artist)));
    return hit ? toTrack(hit) : null;
  });
  const perArtist = new Map<string, number>();
  // at most 3 per artist so one hugely streamed artist can't crowd out the rest
  return found.filter((t): t is Track => {
    if (!t) return false;
    const count = (perArtist.get(t.artistId) ?? 0) + 1;
    perArtist.set(t.artistId, count);
    return count <= 3;
  });
}

/**
 * Candidates: the reference artist (including their other catalog profiles), artists their fans also play, and same-theme songs from public playlists.
 * Returned un-enriched so the browser can start lyrics and enrichment in parallel batches right away.
 */
export async function candidateList(ref: Track, extraGenres: string[] = []): Promise<Track[]> {
  const [related, own, themed, aliases, listeners, versions] = await Promise.all([
    cached(`/artist/${ref.artistId}/related?limit=20`),
    cached(`/artist/${ref.artistId}/top?limit=15`),
    themePlaylistTracks(ref, extraGenres),
    aliasProfiles(ref.artist, ref.artistId),
    listenerTracks(ref),
    get(`/search?q=${enc(`${ref.title} ${ref.artist}`)}&limit=25`),
  ]);
  const aliasTops = await pool(aliases, 3, (a) => cached(`/artist/${a["id"]}/top?limit=10`));
  // The top list sometimes comes back short, so also search each of the artist's profiles by name.
  const ownIds = new Set([ref.artistId, ...aliases.map((a) => String(a["id"]))]);
  const names = [ref.artist, ...aliases.map((a) => String(a["name"]))];
  // Plain names work across scripts; fielded artist queries can return empty/unrelated results.
  const byName = await pool(names, 3, (n) => get(`/search?q=${enc(n)}&limit=50`));
  const artists = ((related?.["data"] ?? []) as J[]).slice(0, 12);
  const tops = await pool(artists, 4, (a) => cached(`/artist/${a["id"]}/top?limit=2`));
  const seen = new Set<string>([ref.id, `${ref.title.toLowerCase()}|${ref.artist.toLowerCase()}`]);
  const list: Track[] = [];
  const add = (t: Track) => {
    const key = `${t.title.toLowerCase()}|${t.artist.toLowerCase()}`;
    if (seen.has(t.id) || seen.has(key)) return;
    seen.add(t.id); seen.add(key);
    list.push(t);
  };
  ((versions?.["data"] ?? []) as J[]).filter((t) => ownIds.has(String(t["artist"]?.["id"]))).slice(0, 12)
    .forEach((t) => add({ ...toTrack(t), relatedRank: -1 }));
  ((own?.["data"] ?? []) as J[]).slice(0, 12).forEach((t) => add({ ...toTrack(t), relatedRank: -1 }));
  aliasTops.forEach((r) => ((r?.["data"] ?? []) as J[]).slice(0, 8).forEach((t) => add({ ...toTrack(t), relatedRank: -1 })));
  byName.forEach((r) => ((r?.["data"] ?? []) as J[]).filter((t) => ownIds.has(String(t["artist"]?.["id"]))).slice(0, 12)
    .forEach((t) => add({ ...toTrack(t), relatedRank: -1 })));
  tops.forEach((r, i) => ((r?.["data"] ?? []) as J[]).forEach((t) => add({ ...toTrack(t), relatedRank: i })));
  // songs listeners commonly pair with this one online, even across genres (e.g. About You → The Night We Met)
  listeners.forEach((t) => add(t.artistId === ref.artistId ? { ...t, relatedRank: -1 } : t));
  const related_n = list.length;
  themed.forEach((t) => { if (list.length < related_n + 50) add(t.artistId === ref.artistId ? { ...t, relatedRank: -1 } : t); });
  return list.slice(0, 96);
}

/** Tempo, loudness, year, genres and fallback preview for a batch of candidates. */
export function enrichMany(ts: Track[]): Promise<Track[]> {
  return pool(ts, 6, (t) => enrich(t));
}

export async function genreList(): Promise<string[]> {
  const r = await cached(`/genre`);
  return ((r?.["data"] ?? []) as J[]).filter((g) => Number(g["id"]) !== 0).map((g) => String(g["name"]));
}

/** A song by an artist that fans of the seed artist also play (for "Surprise me"). */
export async function inspiredBy(artistIds: string[], exclude: string[]): Promise<Track | null> {
  const seed = artistIds[Math.floor(Math.random() * artistIds.length)];
  if (!seed) return null;
  const related = ((await cached(`/artist/${enc(seed)}/related?limit=15`))?.["data"] ?? []) as J[];
  const skip = new Set(exclude);
  for (const a of [...related].sort(() => Math.random() - 0.5).slice(0, 3)) {
    const top = (((await cached(`/artist/${a["id"]}/top?limit=10`))?.["data"] ?? []) as J[]).map(toTrack).filter((t) => !skip.has(t.id));
    const pick = top[Math.floor(Math.random() * top.length)];
    if (pick) return pick;
  }
  return null;
}
