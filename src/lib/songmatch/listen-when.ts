import type { Track } from "./types";

/**
 * "Listen when…" lines picked from the song's lyric themes and mood.
 * These are suggestions based on an inferred reading of the lyrics, not the artist's intent.
 */
const LINES: Record<string, string[]> = {
  "Love & romance": [
    "you catch yourself smiling at your phone.",
    "you're cooking dinner for someone you like.",
    "a slow dance in the kitchen feels like a good idea.",
  ],
  Heartbreak: [
    "you're deleting old photos one at a time.",
    "you need a good cry and a long walk home.",
    "you're pretending you're over it but you're not.",
  ],
  Loneliness: [
    "the group chat is asleep and your thoughts are loud.",
    "it's 2am and the city feels very quiet.",
    "you want company without having to talk.",
  ],
  "Longing & memory": [
    "you miss an old friend but don't want to text them.",
    "you drive past your old school.",
    "you're scrolling back years in your camera roll.",
  ],
  "Self-doubt & struggle": [
    "you're contemplating life decisions.",
    "your head needs untangling before sleep.",
    "you need to feel understood, not fixed.",
  ],
  "Party & nightlife": [
    "you're getting ready to go out.",
    "the pre-drinks playlist needs a lift.",
    "it's Friday and you've earned it.",
  ],
  "Confidence & success": [
    "you're walking into a room like you own it.",
    "you need a dramatic soundtrack for a minor inconvenience.",
    "you just hit send on the big email.",
  ],
  Desire: [
    "the lights are low and the night is long.",
    "you're thinking about someone a little too much.",
  ],
  "Freedom & escape": [
    "the windows are down and the road is empty.",
    "you're dreaming about quitting and moving somewhere warm.",
    "you need to get out of your own head for a while.",
  ],
  "Hope & healing": [
    "you're starting over and it feels right.",
    "the first sunny morning after a long winter.",
    "you need a reminder that things get better.",
  ],
  "Faith & spirituality": [
    "you want a quiet moment to reflect.",
    "you're looking for something bigger than today.",
  ],
  "Anger & conflict": [
    "you need to burn off steam at the gym.",
    "you're replaying an argument you already lost.",
  ],
  // Kept gentle on purpose.
  "Death & mortality": [
    "you're remembering someone you've lost.",
    "you want to sit quietly with something heavy.",
  ],
};

const MOOD_FALLBACK = {
  dark: ["it's raining and you don't mind.", "you want music that matches a heavy day."],
  bright: ["you need a lift on the way to work.", "the weekend is finally here."],
  neutral: ["you want something to think to.", "you're on a long train ride with no plans."],
};

const hash = (s: string) => [...s].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7);

/** Returns null when there's nothing to base a suggestion on. */
export function listenWhen(t: Track): string | null {
  const l = t.lyrics;
  if (!l || l.status === "missing") return null;
  if (l.status === "instrumental") return "Listen when you need to focus without words.";
  const h = hash(t.id);
  const pool = l.themes.length ? LINES[l.themes[0]!] : l.valence < -0.1 ? MOOD_FALLBACK.dark : l.valence > 0.1 ? MOOD_FALLBACK.bright : MOOD_FALLBACK.neutral;
  if (!pool?.length) return null;
  return `Listen when ${pool[h % pool.length]}`;
}
