/**
 * Small documented genre taxonomy used for genre similarity.
 * Each known style maps to one or more broad families. Tags not listed here
 * (e.g. "female vocals", "seen live") are ignored rather than guessed at.
 * Related pairs get partial credit; same-family styles get a little credit.
 */
export const FAMILIES = ["pop", "rock", "metal", "hip hop", "r&b", "electronic", "dance", "folk", "country", "jazz", "blues", "classical", "latin", "reggae", "world", "soundtrack"] as const;
export type Family = (typeof FAMILIES)[number];

/** Specific styles → families. */
export const STYLES: Record<string, Family[]> = {
  "indie pop": ["pop"], "folk pop": ["pop", "folk"], "singer-songwriter": ["folk", "pop"], "sad pop": ["pop"], "bedroom pop": ["pop"],
  "dream pop": ["pop", "rock"], "synth-pop": ["pop", "electronic"], "electropop": ["pop", "electronic"], "dance-pop": ["pop", "dance"],
  "teen pop": ["pop"], "art pop": ["pop"], "chamber pop": ["pop"], "power pop": ["pop", "rock"], "pop rock": ["pop", "rock"],
  "pop punk": ["rock"], "k-pop": ["pop"], "j-pop": ["pop"], "j-rock": ["rock"], "adult contemporary": ["pop"], "soft rock": ["rock", "pop"],
  "indie rock": ["rock"], "indie folk": ["folk"], "alternative rock": ["rock"], "hard rock": ["rock"], "classic rock": ["rock"],
  "glam rock": ["rock"], "glam metal": ["metal", "rock"], "punk": ["rock"], "punk rock": ["rock"], "post-punk": ["rock"], "grunge": ["rock"],
  "shoegaze": ["rock"], "emo": ["rock"], "progressive rock": ["rock"], "psychedelic rock": ["rock"], "visual kei": ["rock", "metal"],
  "heavy metal": ["metal"], "speed metal": ["metal"], "thrash metal": ["metal"], "power metal": ["metal"], "symphonic metal": ["metal"], "metalcore": ["metal"],
  "contemporary r&b": ["r&b"], "alternative r&b": ["r&b"], "neo soul": ["r&b"], "soul": ["r&b"], "pop soul": ["r&b", "pop"], "funk": ["r&b"], "motown": ["r&b"],
  "trap": ["hip hop"], "boom bap": ["hip hop"], "conscious hip hop": ["hip hop"], "pop rap": ["hip hop", "pop"], "cloud rap": ["hip hop"], "drill": ["hip hop"], "lo-fi hip hop": ["hip hop"],
  "house": ["dance", "electronic"], "deep house": ["dance", "electronic"], "techno": ["electronic", "dance"], "edm": ["dance", "electronic"], "trance": ["dance", "electronic"],
  "drum and bass": ["electronic"], "dubstep": ["electronic"], "ambient": ["electronic"], "downtempo": ["electronic"], "trip hop": ["electronic", "hip hop"], "synthwave": ["electronic"],
  "acoustic": ["folk"], "americana": ["folk", "country"], "bluegrass": ["country", "folk"], "country pop": ["country", "pop"],
  "smooth jazz": ["jazz"], "bebop": ["jazz"], "jazz fusion": ["jazz"], "vocal jazz": ["jazz"], "blues rock": ["blues", "rock"],
  "reggaeton": ["latin"], "latin pop": ["latin", "pop"], "bossa nova": ["latin", "jazz"], "salsa": ["latin"], "dancehall": ["reggae"],
  "afrobeats": ["world"], "film score": ["soundtrack"], "orchestral": ["classical"],
  "c-pop": ["pop", "world"], "mandopop": ["pop", "world"], "cantopop": ["pop", "world"], "k-rock": ["rock"], "k-hip hop": ["hip hop"],
  "k-r&b": ["r&b"], "k-indie": ["pop", "rock"], "city pop": ["pop"], "anison": ["pop"], "t-pop": ["pop", "world"], "v-pop": ["pop", "world"],
  "thai pop": ["pop", "world"], "opm": ["pop", "world"], "p-pop": ["pop", "world"], "bollywood": ["world", "soundtrack"], "c-rock": ["rock"],
};

/** Display names for styles shown to users. */
const LABEL: Record<string, string> = {
  "k-pop": "K-Pop", "j-pop": "J-Pop", "j-rock": "J-Rock", "c-pop": "C-Pop", "mandopop": "Mandopop", "cantopop": "Cantopop",
  "k-rock": "K-Rock", "k-hip hop": "K-Hip Hop", "k-r&b": "K-R&B", "k-indie": "K-Indie", "city pop": "City Pop", "anison": "Anime",
  "t-pop": "T-Pop", "v-pop": "V-Pop", "thai pop": "Thai Pop", "opm": "OPM", "p-pop": "P-Pop", "c-rock": "C-Rock", "edm": "EDM", "r&b": "R&B",
  "contemporary r&b": "Contemporary R&B", "alternative r&b": "Alternative R&B",
};
export const styleLabel = (key: string) => LABEL[key] ?? key.replace(/(^|[\s-])(\w)/g, (_, a, b) => a + b.toUpperCase());

/** Aliases from community tags / catalog names to taxonomy keys. */
const ALIAS: Record<string, string> = {
  "synthpop": "synth-pop", "electro-pop": "electropop", "dance pop": "dance-pop", "rnb": "contemporary r&b", "r&b": "r&b", "rhythm and blues": "r&b",
  "pop-soul": "pop soul", "pop/soul": "pop soul", "singer/songwriter": "singer-songwriter", "singer songwriter": "singer-songwriter", "alternative": "alternative rock",
  "hip-hop": "hip hop", "rap": "hip hop", "rap/hip hop": "hip hop", "electro": "electronic", "dance": "dance", "films/games": "soundtrack", "soundtracks": "soundtrack",
  "indie": "indie rock", "alternative pop": "indie pop", "neo-soul": "neo soul", "drum & bass": "drum and bass", "punk-rock": "punk rock",
  "kpop": "k-pop", "k pop": "k-pop", "korean pop": "k-pop", "4th gen k-pop": "k-pop", "3rd gen k-pop": "k-pop", "2nd gen k-pop": "k-pop", "5th gen k-pop": "k-pop",
  "jpop": "j-pop", "j pop": "j-pop", "japanese pop": "j-pop", "jrock": "j-rock", "japanese rock": "j-rock",
  "cpop": "c-pop", "c pop": "c-pop", "chinese pop": "c-pop", "mandarin pop": "mandopop", "mando-pop": "mandopop", "canto-pop": "cantopop", "cantonese pop": "cantopop",
  "chinese rock": "c-rock", "korean rock": "k-rock", "korean hip hop": "k-hip hop", "k-hiphop": "k-hip hop", "k-rap": "k-hip hop", "korean r&b": "k-r&b",
  "korean indie": "k-indie", "anime": "anison", "anime song": "anison", "tpop": "t-pop", "vpop": "v-pop", "ppop": "p-pop", "filipino pop": "opm",
  "asian music": "world", "asian": "world", "world music": "world",
};
/** Broad catalog umbrellas that a specific style should replace on display. */
export const UMBRELLA = new Set(["asian music", "world", "pop", "international pop"]);

/** Explicitly related styles (partial credit, symmetric). */
const RELATED: [string, string][] = [
  ["indie pop", "folk pop"], ["indie pop", "bedroom pop"], ["indie pop", "dream pop"], ["indie pop", "indie folk"], ["folk pop", "singer-songwriter"],
  ["singer-songwriter", "indie folk"], ["singer-songwriter", "acoustic"], ["sad pop", "indie pop"], ["sad pop", "bedroom pop"],
  ["contemporary r&b", "pop soul"], ["contemporary r&b", "neo soul"], ["contemporary r&b", "alternative r&b"], ["soul", "neo soul"], ["soul", "pop soul"], ["soul", "motown"],
  ["adult contemporary", "soft rock"], ["adult contemporary", "pop soul"], ["dance-pop", "electropop"], ["dance-pop", "teen pop"], ["electropop", "synth-pop"],
  ["hard rock", "glam metal"], ["hard rock", "classic rock"], ["hard rock", "heavy metal"], ["glam rock", "glam metal"], ["visual kei", "j-rock"], ["visual kei", "glam metal"],
  ["alternative rock", "indie rock"], ["alternative rock", "grunge"], ["punk rock", "pop punk"], ["punk", "post-punk"], ["pop rock", "power pop"], ["pop rock", "soft rock"],
  ["trap", "cloud rap"], ["trap", "drill"], ["house", "deep house"], ["edm", "house"], ["ambient", "downtempo"], ["trip hop", "downtempo"],
];
const relatedSet = new Set(RELATED.flatMap(([a, b]) => [`${a}|${b}`, `${b}|${a}`]));

export type Known = { kind: "style"; key: string } | { kind: "family"; key: Family };

/** Maps a raw tag/genre name onto the taxonomy, or null when it isn't a known genre. */
export function classify(raw: string): Known | null {
  const n = raw.trim().toLowerCase().replace(/\s+/g, " ");
  const k = ALIAS[n] ?? n;
  if (k in STYLES) return { kind: "style", key: k };
  if ((FAMILIES as readonly string[]).includes(k)) return { kind: "family", key: k as Family };
  return null;
}

export const familiesOf = (style: string): Family[] => STYLES[style] ?? [];

/** 1 = same style, 0.6 = documented relative, 0.25 = same broad family, 0 = unrelated. */
export function styleSimilarity(a: string, b: string): number {
  if (a === b) return 1;
  if (relatedSet.has(`${a}|${b}`)) return 0.6;
  const fa = familiesOf(a), fb = familiesOf(b);
  return fa.some((f) => fb.includes(f)) ? 0.25 : 0;
}
