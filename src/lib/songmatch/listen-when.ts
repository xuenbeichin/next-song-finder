import type { Track } from "./types";

/**
 * "Listen when…" lines picked from the song's lyric themes and mood.
 * These are suggestions based on an inferred reading of the lyrics, not the artist's intent.
 * Each theme has lines for a heavier (dark) and a lighter (bright) mood, mixing playful,
 * poetic and heartfelt tones. Pairs of themes get their own lines so songs feel specific.
 */
type Pools = { dark: string[]; bright: string[] };

const LINES: Record<string, Pools> = {
  "Love & romance": {
    dark: ["you love someone from slightly too far away.", "the porch light is still on for someone.", "you're writing a text you'll never send."],
    bright: ["you catch yourself grinning at your phone.", "a slow dance in the kitchen feels mandatory.", "their hoodie still smells like them.", "you're splitting fries on a first date."],
  },
  Heartbreak: {
    dark: ["you're deleting photos one thumb-swipe at a time.", "the rain on the window feels personal.", "their name still lights up your chest, not your phone."],
    bright: ["you're dancing it off in your bedroom mirror.", "you've finally stopped checking their stories.", "the heartbreak has turned into a good story."],
  },
  Loneliness: {
    dark: ["the group chat is asleep and your thoughts aren't.", "the streetlights are your only company.", "your room feels bigger than it should."],
    bright: ["you're taking yourself out for dinner, table for one.", "you're wandering a city that doesn't know you.", "your own company is starting to feel good."],
  },
  "Longing & memory": {
    dark: ["an old song ambushes you in the supermarket.", "you drive past a house that used to be home.", "you're scrolling back six years in your camera roll."],
    bright: ["summer smells exactly like it did at sixteen.", "you find a ticket stub in an old jacket.", "you're planning a reunion that's long overdue."],
  },
  "Self-doubt & struggle": {
    dark: ["your head needs untangling before sleep.", "you need to feel understood, not fixed.", "the ceiling has heard all your what-ifs."],
    bright: ["you're giving yourself a pep talk in the car.", "you just did the scary thing anyway.", "small wins are the only ones that count today."],
  },
  "Party & nightlife": {
    dark: ["it's 3am and the party is turning philosophical.", "the club lights hide what you're feeling.", "you're dancing to forget, just for tonight."],
    bright: ["the pre-game playlist needs a hero.", "your outfit deserves a soundtrack.", "it's Friday and the floor is calling.", "someone just shouted 'one more song!'"],
  },
  "Confidence & success": {
    dark: ["you're proving them wrong, quietly.", "you've clawed your way back up and know it."],
    bright: ["you walk into a room like you own the lease.", "a minor victory needs a dramatic soundtrack.", "you just hit send on the big email.", "your reflection gives you a nod."],
  },
  Desire: {
    dark: ["the lights are low and the night is long.", "you're thinking about someone a little too much."],
    bright: ["eye contact across the room lasts a beat too long.", "you're getting ready for a date you're excited about."],
  },
  "Freedom & escape": {
    dark: ["you need to outrun your own head for a while.", "the highway at night feels like an exit.", "you're packing a bag you might actually use."],
    bright: ["the windows are down and the road is empty.", "you're daydreaming about a one-way ticket.", "the weekend starts the second you leave the office."],
  },
  "Hope & healing": {
    dark: ["you're holding on for the morning.", "the worst is over, mostly.", "you need a hand on your shoulder in song form."],
    bright: ["it's the first warm morning after a long winter.", "you're starting over and it feels right.", "you finally open the curtains again."],
  },
  "Faith & spirituality": {
    dark: ["you're asking big questions at a small hour.", "you need something steady to lean on."],
    bright: ["the sky looks enormous and you feel tiny, in a good way.", "gratitude hits you on an ordinary Tuesday."],
  },
  "Anger & conflict": {
    dark: ["you're replaying an argument you already lost.", "slamming doors isn't enough anymore."],
    bright: ["the punching bag needs to know who's boss.", "you need to burn off steam on a fast run."],
  },
  // Kept gentle on purpose.
  "Death & mortality": {
    dark: ["you're remembering someone you've lost.", "you want to sit quietly with something heavy."],
    bright: ["you're celebrating a life well lived.", "an old photo makes you smile through it."],
  },
};

/** Lines for common theme combinations (order-independent). */
const PAIRS: Record<string, string[]> = {
  "Heartbreak|Love & romance": ["you still love them, and that's the problem.", "you're slow-dancing alone with a memory."],
  "Heartbreak|Longing & memory": ["their old playlist is still on shuffle.", "every street in town has their fingerprints on it."],
  "Longing & memory|Love & romance": ["you're rereading old love letters, or old texts.", "you remember exactly what they wore that night."],
  "Heartbreak|Loneliness": ["half the bed feels like an ocean.", "dinner for two became dinner for one."],
  "Freedom & escape|Hope & healing": ["you're driving toward a fresh start.", "you're leaving the old version of you at the gas station."],
  "Confidence & success|Party & nightlife": ["you're the main character tonight and everyone knows it.", "the VIP section is wherever you're standing."],
  "Desire|Party & nightlife": ["the dance floor is a little too crowded, in the best way.", "you lock eyes under the strobe lights."],
  "Loneliness|Self-doubt & struggle": ["you're the only one awake and it's all a bit much.", "you need a song that sits next to you."],
};

const MOOD_FALLBACK: Pools & { neutral: string[] } = {
  dark: ["it's raining and you don't mind.", "the day was heavy and you want company in it.", "you're watching the city from a bus window."],
  bright: ["you need a lift on the way to work.", "the sun is out and so are you.", "you're cleaning the flat and it's somehow fun."],
  neutral: ["you want something to think to.", "you're on a long train ride with no plans.", "the coffee is fresh and the inbox can wait."],
};

const INSTRUMENTAL = ["you need to focus without words.", "words would only get in the way.", "you're painting, coding or daydreaming."];

/** For songs without lyrics yet: based on the catalog tempo only. */
const BY_TEMPO = {
  slow: ["the night is quiet and so are you.", "you're watching headlights blur from the passenger seat.", "you want to slow the whole day down.", "the candles are lit and the phone is face-down."],
  mid: ["you're walking somewhere with no rush to arrive.", "the afternoon needs a gentle push.", "you're cooking something that takes its time.", "the playlist needs a steady heartbeat."],
  fast: ["your legs want to run before your brain agrees.", "the city is moving and you're keeping up.", "you need a jolt stronger than coffee.", "the car speakers deserve a workout."],
  unknown: ["you're in the mood to discover something new.", "you've got headphones in and nowhere to be.", "you want a song you haven't worn out yet."],
};

const hash = (s: string) => [...s].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7);

/** Picks an unused line if possible; once a pool is used up, lines may repeat. */
function pick(pool: string[], h: number, used?: Set<string>): string | null {
  for (let i = 0; i < pool.length; i++) {
    const line = pool[(h + i) % pool.length]!;
    if (!used?.has(line)) { used?.add(line); return line; }
  }
  return null;
}

/** Every song gets a line: lyrics first, otherwise its tempo. */
export function listenWhen(t: Track, used?: Set<string>): string {
  const l = t.lyrics;
  const h = hash(t.id);
  const pools: string[][] = [];
  if (l?.status === "instrumental") pools.push(INSTRUMENTAL);
  else if (l?.status === "found" && (l.themes.length || l.valence)) {
    const mood: "dark" | "bright" = l.valence < 0 ? "dark" : "bright";
    const [a, b] = l.themes;
    if (a && b) pools.push(PAIRS[[a, b].sort().join("|")] ?? []);
    for (const th of [a, b]) if (th && LINES[th]) pools.push(LINES[th]![mood], LINES[th]![mood === "dark" ? "bright" : "dark"]);
    pools.push(Math.abs(l.valence) <= 0.1 ? MOOD_FALLBACK.neutral : MOOD_FALLBACK[mood]);
  }
  const bpm = t.bpm ?? 0;
  pools.push(BY_TEMPO[!bpm ? "unknown" : bpm < 90 ? "slow" : bpm < 125 ? "mid" : "fast"]);
  const nonEmpty = pools.filter((p) => p.length);
  for (const pool of nonEmpty) {
    const line = pick(pool, h, used);
    if (line) return `Listen when ${line}`;
  }
  // All fresh lines used: repeat the best-fitting one.
  const best = nonEmpty[0]!;
  return `Listen when ${best[h % best.length]}`;
}
