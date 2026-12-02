import type { Recommendation, Track } from "./types";

/** Broad sung-language group; "latin" covers English and other Latin-script languages. */
export type LanguageGroup = "chinese" | "japanese" | "korean" | "spanish" | "latin";

const HANGUL = /\p{Script=Hangul}/u;
const KANA = /[\p{Script=Hiragana}\p{Script=Katakana}]/u;
const HAN = /\p{Script=Han}/u;
const LATIN = /\p{Script=Latin}/u;

const TAG_HINTS: [RegExp, LanguageGroup][] = [
  [/mandopop|c-pop|cpop|cantopop|chinese|mandarin|cantonese|taiwan|hong kong/i, "chinese"],
  [/k-pop|kpop|korean|k-indie|k-r&b/i, "korean"],
  [/j-pop|jpop|j-rock|japanese|anime|vocaloid|city pop/i, "japanese"],
  [/latin|reggaeton|spanish|español|bachata|salsa|urbano|corrido/i, "spanish"],
];
const ISRC_COUNTRY: Record<string, LanguageGroup> = { TW: "chinese", HK: "chinese", CN: "chinese", MO: "chinese", KR: "korean", JP: "japanese" };

function fromText(text: string): LanguageGroup | null {
  if (HANGUL.test(text)) return "korean";
  if (KANA.test(text)) return "japanese";
  if (HAN.test(text)) return "chinese";
  return null;
}

/** Best guess from title, artist, album, community style tags and the recording's country code; null = can't tell. */
export function songLanguage(t: Track): LanguageGroup | null {
  const script = fromText(`${t.title} ${t.artist} ${t.album ?? ""}`);
  if (script) return script;
  const tags = [...(t.style?.recording ?? []), ...(t.style?.artist ?? [])].map((s) => s.name);
  for (const [re, lang] of TAG_HINTS) if (tags.some((n) => re.test(n))) return lang;
  const country = ISRC_COUNTRY[(t.isrc ?? "").slice(0, 2).toUpperCase()];
  if (country) return country;
  return LATIN.test(t.title) ? "latin" : null;
}

/**
 * Languages per artist across a pool: an artist with any CJK-script song counts as that language,
 * so their English-titled songs aren't mistaken for English-language ones.
 */
export function artistLanguages(tracks: Track[]): Map<string, LanguageGroup> {
  const out = new Map<string, LanguageGroup>();
  for (const t of tracks) {
    const lang = songLanguage(t);
    if (lang && lang !== "latin") out.set(t.artistId, lang);
  }
  return out;
}

/** Keeps songs whose language matches the reference; unknown languages and the reference artist are always kept. */
export function sameLanguage(recs: Recommendation[], ref: Track): Recommendation[] {
  const byArtist = artistLanguages([ref, ...recs.map((r) => r.track)]);
  const lang = (t: Track) => {
    const own = songLanguage(t);
    return own === "latin" || own === null ? byArtist.get(t.artistId) ?? own : own;
  };
  const target = lang(ref);
  if (!target) return recs;
  return recs.filter((r) => r.track.artistId === ref.artistId || r.sameArtist || (lang(r.track) ?? target) === target);
}
