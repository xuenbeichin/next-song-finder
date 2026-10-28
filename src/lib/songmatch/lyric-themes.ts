/**
 * Theme and mood reading from lyric text using an open, hand-written word list.
 * Runs on the server; only the resulting labels leave it (never the lyrics).
 */

export const THEMES: Record<string, string[]> = {
  "Love & romance": ["love", "lover", "kiss", "darling", "baby", "heart", "hold you", "romance", "forever", "my girl", "my boy", "adore"],
  Heartbreak: ["broken", "goodbye", "tears", "cry", "crying", "lost you", "left me", "leave me", "miss you", "hurts", "pain", "over now", "without you", "let go"],
  "Loneliness": ["alone", "lonely", "empty", "nobody", "by myself", "on my own", "isolated", "no one", "silence", "cold"],
  "Longing & memory": ["remember", "memories", "used to", "back then", "yesterday", "wish", "again", "past", "dream", "still", "nostalgia"],
  "Self-doubt & struggle": ["anxiety", "afraid", "scared", "fear", "lost", "wrong", "can't sleep", "demons", "mind", "tired", "falling", "pressure", "hurt myself"],
  "Party & nightlife": ["party", "dance", "club", "tonight", "drinks", "shots", "dj", "floor", "lit", "turn up", "weekend", "bottle"],
  "Confidence & success": ["money", "rich", "boss", "winning", "crown", "king", "queen", "fame", "hustle", "top", "made it", "diamonds"],
  "Desire": ["want you", "need you", "body", "touch", "skin", "taste", "closer", "bed", "lips", "tonight"],
  "Freedom & escape": ["free", "run away", "escape", "fly", "road", "highway", "drive", "wild", "far away", "break out"],
  "Hope & healing": ["hope", "light", "heal", "rise", "better", "brighter", "okay", "survive", "strong", "believe", "tomorrow"],
  "Faith & spirituality": ["god", "heaven", "pray", "prayer", "soul", "angel", "lord", "grace", "holy", "jesus"],
  "Anger & conflict": ["hate", "fight", "war", "enemy", "kill", "blood", "fire", "rage", "fuck", "revenge", "liar"],
  "Death & mortality": ["die", "dead", "death", "grave", "funeral", "dying", "ghost", "bury", "end of me"],
};

const POSITIVE = ["love", "happy", "smile", "laugh", "good", "beautiful", "sunshine", "joy", "glad", "free", "alive", "best", "sweet", "shine", "bright", "fun", "dance", "hope", "safe", "perfect", "lucky", "warm"];
const NEGATIVE = ["sad", "cry", "tears", "pain", "hurt", "broken", "alone", "lonely", "dark", "die", "dead", "hate", "lost", "fear", "afraid", "cold", "empty", "wrong", "bad", "sorry", "blue", "tired", "lie", "goodbye", "never"];

export interface LyricReading {
  themes: string[];
  /** -1 (dark/sad) … +1 (bright/happy) */
  valence: number;
  /** a few theme words actually found, for explanations */
  cues: Record<string, string[]>;
}

const count = (text: string, phrase: string) => {
  const re = new RegExp(`\\b${phrase.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "g");
  return text.match(re)?.length ?? 0;
};

export function readLyrics(lyrics: string): LyricReading {
  const text = lyrics.toLowerCase().replace(/[’']/g, "'");
  const words = Math.max(1, text.split(/\s+/).length);
  const scored = Object.entries(THEMES)
    .map(([name, cues]) => {
      const hits = cues.map((c) => [c, count(text, c)] as const).filter(([, n]) => n > 0);
      // distinct cue words matter more than one word repeated in a chorus
      const score = hits.length * 2 + hits.reduce((s, [, n]) => s + Math.min(n, 4), 0);
      return { name, score, cues: hits.sort((a, b) => b[1] - a[1]).slice(0, 3).map(([c]) => c) };
    })
    .filter((t) => t.score >= 5)
    .sort((a, b) => b.score - a.score)
    .slice(0, 3);
  const pos = POSITIVE.reduce((s, w) => s + count(text, w), 0);
  const neg = NEGATIVE.reduce((s, w) => s + count(text, w), 0);
  const valence = pos + neg === 0 ? 0 : Math.max(-1, Math.min(1, ((pos - neg) / (pos + neg)) * Math.min(1, (pos + neg) / (words / 40))));
  return {
    themes: scored.map((t) => t.name),
    valence: Math.round(valence * 100) / 100,
    cues: Object.fromEntries(scored.map((t) => [t.name, t.cues])),
  };
}

export const moodLabel = (v: number) =>
  v <= -0.45 ? "dark, melancholic" : v < -0.1 ? "bittersweet" : v <= 0.1 ? "neutral" : v < 0.45 ? "warm" : "upbeat, bright";
