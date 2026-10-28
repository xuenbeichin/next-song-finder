import type { Track } from "./types";

type T = Omit<Track, "id" | "themes" | "themeBasis"> & { id?: string; themes?: string[] };
const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "");

/**
 * Sample catalog. Feature values are hand-written illustrations,
 * NOT measured audio analysis.
 */
const raw: T[] = [
  { title: "past won't leave my bed", artist: "Joji", album: "SMITHEREENS", year: 2022, genres: ["Alternative R&B", "Bedroom Pop"], popularity: 74, hues: [210, 280],
    features: { vocal: [0.9, 0.2, 0.6, 0.3, 0.3], instruments: [0.6, 0.3, 0.5, 0.4, 0.3, 0.1], mood: [0.95, 0.15, 0.4, 0.7], sound: [0.5, 0.5, 0.8, 0.8], bpm: 72 },
    vocalDesc: "airy, wounded vocals", instrDesc: "hazy keys and soft synth pads", moodDesc: "heartbroken late-night", soundDesc: "sparse, reverb-soaked production" },
  { title: "Glimpse of Us", artist: "Joji", album: "SMITHEREENS", year: 2022, genres: ["Alternative R&B", "Indie Pop"], popularity: 92, hues: [30, 350],
    features: { vocal: [0.8, 0.2, 0.7, 0.3, 0.1], instruments: [0.1, 0.1, 1, 0, 0.3, 0], mood: [1, 0.2, 0.5, 0.5], sound: [0.1, 0.8, 0.6, 0.9], bpm: 85 },
    vocalDesc: "aching falsetto vocals", instrDesc: "solo piano", moodDesc: "longing, bittersweet", soundDesc: "intimate, close-mic production" },
  { title: "SLOW DANCING IN THE DARK", artist: "Joji", album: "BALLADS 1", year: 2018, genres: ["Alternative R&B", "Bedroom Pop"], popularity: 88, hues: [260, 320],
    features: { vocal: [0.8, 0.4, 0.6, 0.4, 0.3], instruments: [0.7, 0.4, 0.4, 0.5, 0.2, 0.2], mood: [0.9, 0.4, 0.3, 0.8], sound: [0.6, 0.4, 0.9, 0.6], bpm: 89 },
    vocalDesc: "strained, airy vocals", instrDesc: "muffled synths and slow drums", moodDesc: "brooding, nocturnal", soundDesc: "lo-fi, washed-out production" },
  { title: "Sanctuary", artist: "Joji", album: "Nectar", year: 2019, genres: ["Alternative R&B", "Indie Pop"], popularity: 80, hues: [190, 140],
    features: { vocal: [0.8, 0.2, 0.7, 0.3, 0.2], instruments: [0.7, 0.3, 0.2, 0.6, 0.3, 0.2], mood: [0.5, 0.5, 0.8, 0.3], sound: [0.3, 0.8, 0.6, 0.4], bpm: 92 },
    vocalDesc: "breathy falsetto", instrDesc: "glossy synths and soft beats", moodDesc: "dreamy, romantic", soundDesc: "polished, warm production" },
  { title: "Gimme Love", artist: "Joji", album: "Nectar", year: 2020, genres: ["Alternative R&B", "Electronic"], popularity: 70, hues: [330, 40],
    features: { vocal: [0.7, 0.3, 0.6, 0.3, 0.4], instruments: [0.8, 0.3, 0.3, 0.6, 0.2, 0.3], mood: [0.6, 0.6, 0.6, 0.5], sound: [0.3, 0.8, 0.6, 0.4], bpm: 108 },
    vocalDesc: "layered, airy vocals", instrDesc: "bright synths over a beat switch", moodDesc: "restless, yearning", soundDesc: "glossy, two-part production" },
  { title: "Ivy", artist: "Frank Ocean", album: "Blonde", year: 2016, genres: ["Alternative R&B", "Soul"], popularity: 86, hues: [50, 90],
    features: { vocal: [0.7, 0.3, 0.6, 0.4, 0.5], instruments: [0.2, 1, 0.1, 0, 0.1, 0], mood: [0.9, 0.3, 0.7, 0.4], sound: [0.4, 0.6, 0.7, 0.8], bpm: 116 },
    vocalDesc: "pitched, tender vocals", instrDesc: "lone electric guitar", moodDesc: "nostalgic, heartsick", soundDesc: "sparse, room-filling production" },
  { title: "Self Control", artist: "Frank Ocean", album: "Blonde", year: 2016, genres: ["Alternative R&B", "Soul"], popularity: 84, hues: [40, 200],
    features: { vocal: [0.8, 0.2, 0.7, 0.3, 0.5], instruments: [0.2, 0.9, 0.1, 0, 0.3, 0], mood: [0.9, 0.2, 0.6, 0.5], sound: [0.3, 0.6, 0.8, 0.8], bpm: 79 },
    vocalDesc: "layered falsetto", instrDesc: "soft guitar and choir swells", moodDesc: "wistful late-night", soundDesc: "minimal, echoing production" },
  { title: "Get You", artist: "Daniel Caesar", album: "Freudian", year: 2017, genres: ["Soul", "Alternative R&B"], popularity: 85, hues: [20, 60],
    features: { vocal: [0.7, 0.1, 0.8, 0.3, 0.1], instruments: [0.2, 0.6, 0.5, 0.2, 0.2, 0.4], mood: [0.3, 0.3, 1, 0.1], sound: [0.2, 0.8, 0.5, 0.6], bpm: 72 },
    vocalDesc: "silky falsetto", instrDesc: "warm guitar and bass", moodDesc: "tender, devoted", soundDesc: "warm, organic production" },
  { title: "Pluto Projector", artist: "Rex Orange County", album: "Pony", year: 2019, genres: ["Indie Pop", "Bedroom Pop"], popularity: 72, hues: [10, 230],
    features: { vocal: [0.6, 0.3, 0.4, 0.3, 0.1], instruments: [0.3, 0.4, 0.8, 0.1, 0.8, 0.2], mood: [0.8, 0.3, 0.7, 0.3], sound: [0.3, 0.6, 0.6, 0.6], bpm: 70 },
    vocalDesc: "fragile, conversational vocals", instrDesc: "piano and swelling strings", moodDesc: "vulnerable, slow-burn", soundDesc: "cinematic, slow-build production" },
  { title: "Bags", artist: "Clairo", album: "Immunity", year: 2019, genres: ["Bedroom Pop", "Indie Pop"], popularity: 78, hues: [140, 60],
    features: { vocal: [0.9, 0.1, 0.3, 0.2, 0.2], instruments: [0.5, 0.5, 0.3, 0.3, 0.1, 0.4], mood: [0.7, 0.3, 0.6, 0.4], sound: [0.5, 0.5, 0.6, 0.6], bpm: 104 },
    vocalDesc: "soft, whispered vocals", instrDesc: "muted guitar and synth bass", moodDesc: "anxious, tender", soundDesc: "hushed bedroom production" },
  { title: "Dark Red", artist: "Steve Lacy", album: "Steve Lacy's Demo", year: 2017, genres: ["Alternative R&B", "Indie Pop"], popularity: 83, hues: [0, 20],
    features: { vocal: [0.5, 0.4, 0.6, 0.3, 0.2], instruments: [0.1, 0.9, 0.1, 0.3, 0, 0.5], mood: [0.6, 0.6, 0.4, 0.5], sound: [0.9, 0.2, 0.3, 0.6], bpm: 86 },
    vocalDesc: "loose falsetto", instrDesc: "fuzzy guitar riffs", moodDesc: "paranoid, lovesick", soundDesc: "raw, home-recorded production" },
  { title: "Chamber of Reflection", artist: "Mac DeMarco", album: "Salad Days", year: 2014, genres: ["Indie Pop", "Bedroom Pop"], popularity: 77, hues: [170, 210],
    features: { vocal: [0.5, 0.3, 0.2, 0.5, 0.3], instruments: [1, 0.1, 0.2, 0.2, 0, 0.3], mood: [0.8, 0.2, 0.3, 0.7], sound: [0.8, 0.2, 0.7, 0.7], bpm: 68 },
    vocalDesc: "detached, murmured vocals", instrDesc: "wobbly vintage synths", moodDesc: "lonely, hypnotic", soundDesc: "lo-fi tape-warped production" },
  { title: "Holocene", artist: "Bon Iver", album: "Bon Iver, Bon Iver", year: 2011, genres: ["Folk", "Indie Pop"], popularity: 75, hues: [200, 180],
    features: { vocal: [0.9, 0.1, 0.9, 0.2, 0.2], instruments: [0.1, 0.9, 0.2, 0, 0.3, 0.3], mood: [0.8, 0.2, 0.6, 0.4], sound: [0.3, 0.6, 0.9, 0.6], bpm: 74 },
    vocalDesc: "ghostly falsetto", instrDesc: "finger-picked guitar", moodDesc: "reflective, wintry", soundDesc: "spacious, reverb-heavy production" },
  { title: "Wicked Games", artist: "The Weeknd", album: "House of Balloons", year: 2011, genres: ["Alternative R&B", "Electronic"], popularity: 82, hues: [280, 0],
    features: { vocal: [0.7, 0.3, 0.7, 0.3, 0.4], instruments: [0.6, 0.5, 0, 0.6, 0.1, 0.1], mood: [0.8, 0.3, 0.2, 1], sound: [0.4, 0.5, 0.9, 0.6], bpm: 112 },
    vocalDesc: "high, haunted vocals", instrDesc: "dark synths and echoing guitar", moodDesc: "dark, hedonistic", soundDesc: "smoky, cavernous production" },
  { title: "Retrograde", artist: "James Blake", album: "Overgrown", year: 2013, genres: ["Electronic", "Soul"], popularity: 68, hues: [230, 200],
    features: { vocal: [0.6, 0.2, 0.8, 0.4, 0.6], instruments: [0.9, 0, 0.5, 0.5, 0, 0.1], mood: [0.8, 0.4, 0.4, 0.7], sound: [0.2, 0.7, 0.7, 0.8], bpm: 75 },
    vocalDesc: "soaring, processed falsetto", instrDesc: "humming bass synths and claps", moodDesc: "tense, devotional", soundDesc: "sparse, sub-heavy production" },
  { title: "like i need u", artist: "keshi", album: "skeletons", year: 2019, genres: ["Alternative R&B", "Bedroom Pop"], popularity: 66, hues: [300, 240],
    features: { vocal: [0.9, 0.1, 0.5, 0.2, 0.4], instruments: [0.4, 0.6, 0.2, 0.6, 0, 0], mood: [0.8, 0.3, 0.5, 0.5], sound: [0.6, 0.4, 0.7, 0.7], bpm: 80 },
    vocalDesc: "airy, whispered vocals", instrDesc: "soft guitar loops and 808s", moodDesc: "lovesick late-night", soundDesc: "lo-fi, intimate production" },
  { title: "Romantic Homicide", artist: "d4vd", album: "Petals to Thorns", year: 2022, genres: ["Indie Pop", "Bedroom Pop"], popularity: 87, hues: [350, 300],
    features: { vocal: [0.8, 0.2, 0.5, 0.3, 0.2], instruments: [0.3, 0.8, 0.2, 0.3, 0.1, 0.2], mood: [0.9, 0.3, 0.3, 0.7], sound: [0.5, 0.5, 0.8, 0.7], bpm: 132 },
    vocalDesc: "airy, melancholy vocals", instrDesc: "reverb-drenched guitar", moodDesc: "heartbroken, eerie", soundDesc: "dreamy bedroom production" },
  { title: "Apocalypse", artist: "Cigarettes After Sex", album: "Cigarettes After Sex", year: 2017, genres: ["Indie Pop", "Rock"], popularity: 81, hues: [220, 250],
    features: { vocal: [1, 0, 0.4, 0.2, 0.1], instruments: [0.2, 1, 0, 0, 0, 0.5], mood: [0.8, 0.1, 0.6, 0.5], sound: [0.4, 0.5, 1, 0.8], bpm: 94 },
    vocalDesc: "hushed, androgynous vocals", instrDesc: "chiming reverb guitar", moodDesc: "slow, romantic haze", soundDesc: "glacial, dream-pop production" },
  { title: "Coffee", artist: "beabadoobee", album: "Patched Up", year: 2017, genres: ["Bedroom Pop", "Folk"], popularity: 60, hues: [30, 20],
    features: { vocal: [0.9, 0.1, 0.3, 0.1, 0], instruments: [0, 1, 0, 0, 0, 0], mood: [0.5, 0.2, 0.9, 0.1], sound: [0.9, 0.1, 0.3, 1], bpm: 98 },
    vocalDesc: "soft, breathy vocals", instrDesc: "bare acoustic guitar", moodDesc: "cosy, sweet", soundDesc: "bare-bones demo production" },
  { title: "Dead Man Walking", artist: "Brent Faiyaz", album: "F**k the World", year: 2020, genres: ["Alternative R&B", "Hip-Hop"], popularity: 79, hues: [0, 270],
    features: { vocal: [0.6, 0.4, 0.5, 0.4, 0.4], instruments: [0.5, 0.3, 0.2, 0.9, 0.1, 0], mood: [0.6, 0.4, 0.4, 0.8], sound: [0.3, 0.8, 0.6, 0.7], bpm: 70 },
    vocalDesc: "smooth, detached vocals", instrDesc: "minimal 808s and keys", moodDesc: "cold, self-destructive", soundDesc: "moody, low-lit production" },
  { title: "Exit Music (For a Film)", artist: "Radiohead", album: "OK Computer", year: 1997, genres: ["Rock", "Alternative R&B"], popularity: 73, hues: [180, 120],
    features: { vocal: [0.7, 0.4, 0.6, 0.3, 0.1], instruments: [0.3, 0.8, 0, 0, 0.2, 0.4], mood: [1, 0.3, 0.2, 0.9], sound: [0.3, 0.6, 0.8, 0.6], bpm: 104 },
    vocalDesc: "fragile, rising vocals", instrDesc: "acoustic guitar and mellotron", moodDesc: "dread-filled, grieving", soundDesc: "cinematic slow-build production" },
  { title: "Lover, You Should've Come Over", artist: "Jeff Buckley", album: "Grace", year: 1994, genres: ["Rock", "Soul"], popularity: 58, hues: [40, 10],
    features: { vocal: [0.6, 0.5, 0.8, 0.4, 0], instruments: [0.1, 0.8, 0.3, 0, 0.1, 0.5], mood: [1, 0.4, 0.6, 0.5], sound: [0.2, 0.6, 0.7, 0.4], bpm: 64 },
    vocalDesc: "soaring, emotional falsetto", instrDesc: "guitar and church organ", moodDesc: "aching regret", soundDesc: "live, roomy production" },
  { title: "No Ordinary Love", artist: "Sade", album: "Love Deluxe", year: 1992, genres: ["Soul"], popularity: 76, hues: [200, 30],
    features: { vocal: [0.5, 0.3, 0.2, 0.8, 0], instruments: [0.4, 0.6, 0.2, 0.2, 0.2, 0.6], mood: [0.7, 0.3, 0.7, 0.6], sound: [0.1, 0.9, 0.7, 0.5], bpm: 74 },
    vocalDesc: "low, smoky vocals", instrDesc: "deep bass and guitar", moodDesc: "devoted, aching", soundDesc: "lush, polished production" },
  { title: "Teardrop", artist: "Massive Attack", album: "Mezzanine", year: 1998, genres: ["Electronic"], popularity: 71, hues: [210, 30],
    features: { vocal: [0.9, 0.1, 0.6, 0.2, 0], instruments: [0.4, 0.2, 0.6, 0.7, 0.2, 0.2], mood: [0.7, 0.3, 0.5, 0.7], sound: [0.3, 0.7, 0.7, 0.7], bpm: 77 },
    vocalDesc: "ethereal, floating vocals", instrDesc: "harpsichord and heartbeat drums", moodDesc: "fragile, nocturnal", soundDesc: "dark, spacious trip-hop production" },
  // Rock examples used to demonstrate Theme vs Genre vs Composition.
  // Themes are editorial sample interpretations, not verified lyric analysis.
  { title: "Wish You Were Here", artist: "Pink Floyd", album: "Wish You Were Here", year: 1975, genres: ["Progressive Rock", "Rock"], popularity: 82, hues: [30, 200],
    themes: ["grief", "friendship", "absence", "longing"],
    features: { vocal: [0.4, 0.5, 0.1, 0.5, 0], instruments: [0.1, 1, 0.3, 0, 0, 0.5], mood: [0.85, 0.3, 0.7, 0.4], sound: [0.3, 0.6, 0.5, 0.6], bpm: 60 },
    vocalDesc: "plain-spoken, weary vocals", instrDesc: "a simple guitar-led arrangement", moodDesc: "reflective, wistful", soundDesc: "warm, uncluttered production" },
  { title: "So Far Away", artist: "Avenged Sevenfold", album: "Nightmare", year: 2010, genres: ["Metal", "Hard Rock", "Rock"], popularity: 72, hues: [0, 260],
    themes: ["grief", "friendship", "loss", "longing", "remembrance"],
    features: { vocal: [0.2, 0.8, 0.1, 0.6, 0], instruments: [0.1, 1, 0.2, 0, 0.4, 1], mood: [0.85, 0.6, 0.5, 0.5], sound: [0.1, 0.9, 0.5, 0.2], bpm: 70 },
    vocalDesc: "gravelly, emotive vocals", instrDesc: "a full-band arrangement with a prominent electric-guitar solo", moodDesc: "mournful, devoted", soundDesc: "big rock-ballad production" },
  { title: "Like a Stone", artist: "Audioslave", album: "Audioslave", year: 2002, genres: ["Alternative Rock", "Hard Rock", "Rock"], popularity: 85, hues: [20, 50],
    themes: ["death", "remembrance", "loss", "friendship", "loneliness"],
    features: { vocal: [0.2, 0.8, 0.3, 0.6, 0], instruments: [0, 1, 0, 0, 0, 1], mood: [0.8, 0.5, 0.4, 0.6], sound: [0.1, 0.8, 0.4, 0.4], bpm: 108 },
    vocalDesc: "soulful, raspy vocals", instrDesc: "steady guitar riffs and live drums", moodDesc: "solemn, searching", soundDesc: "clean, punchy rock production" },
  { title: "Let Down", artist: "Radiohead", album: "OK Computer", year: 1997, genres: ["Alternative Rock", "Rock"], popularity: 78, hues: [190, 90],
    themes: ["alienation", "sadness", "self-reflection", "depression"],
    features: { vocal: [0.7, 0.2, 0.5, 0.3, 0.1], instruments: [0.2, 1, 0.1, 0, 0.1, 0.6], mood: [0.85, 0.4, 0.4, 0.6], sound: [0.2, 0.6, 0.8, 0.4], bpm: 76 },
    vocalDesc: "floating, melancholy vocals", instrDesc: "interlocking chiming guitars", moodDesc: "detached, aching", soundDesc: "layered, shimmering production" },
  { title: "Endless Rain", artist: "X Japan", album: "Blue Blood", year: 1989, genres: ["Metal", "Rock"], popularity: 60, hues: [240, 330],
    themes: ["sorrow", "longing", "heartbreak", "healing"],
    features: { vocal: [0.5, 0.3, 0.6, 0.3, 0], instruments: [0, 0.8, 1, 0, 0.8, 0.7], mood: [0.95, 0.4, 0.6, 0.5], sound: [0.1, 0.8, 0.7, 0.3], bpm: 72 },
    vocalDesc: "high, dramatic vocals", instrDesc: "piano, strings and a guitar solo", moodDesc: "sorrowful, cathartic", soundDesc: "sweeping power-ballad production" },
  { title: "Don't Cry", artist: "Guns N' Roses", album: "Use Your Illusion I", year: 1991, genres: ["Hard Rock", "Rock"], popularity: 80, hues: [10, 40],
    themes: ["heartbreak", "farewell", "comfort", "love"],
    features: { vocal: [0.3, 0.7, 0.4, 0.4, 0], instruments: [0, 1, 0.2, 0, 0.2, 0.8], mood: [0.85, 0.4, 0.6, 0.4], sound: [0.1, 0.8, 0.5, 0.3], bpm: 66 },
    vocalDesc: "raspy, pleading vocals", instrDesc: "acoustic and lead guitars over a band", moodDesc: "tender, resigned", soundDesc: "polished rock-ballad production" },
  { title: "November Rain", artist: "Guns N' Roses", album: "Use Your Illusion I", year: 1991, genres: ["Hard Rock", "Rock"], popularity: 88, hues: [220, 10],
    themes: ["love", "fear of loss", "change", "heartbreak"],
    features: { vocal: [0.3, 0.7, 0.3, 0.4, 0], instruments: [0.1, 0.9, 1, 0, 1, 0.8], mood: [0.85, 0.5, 0.6, 0.4], sound: [0, 0.9, 0.7, 0.1], bpm: 80 },
    vocalDesc: "raspy, soaring vocals", instrDesc: "piano, orchestral strings and guitar solos", moodDesc: "epic, bittersweet", soundDesc: "grand, orchestral production" },
  { title: "Purple Rain", artist: "Prince", album: "Purple Rain", year: 1984, genres: ["Pop Rock", "Rock", "Soul"], popularity: 86, hues: [290, 320],
    themes: ["regret", "farewell", "love", "redemption"],
    features: { vocal: [0.4, 0.4, 0.8, 0.3, 0], instruments: [0.3, 1, 0.3, 0, 0.5, 0.8], mood: [0.85, 0.5, 0.8, 0.3], sound: [0.1, 0.7, 0.8, 0.2], bpm: 57 },
    vocalDesc: "impassioned falsetto vocals", instrDesc: "gospel-tinged guitar and strings", moodDesc: "regretful, uplifting", soundDesc: "spacious live-feel production" },
  // Invented sample artists — illustrate underground discovery.
  { title: "Velvet Static", artist: "Low Tide Hotel", album: "Rooms Without Windows", year: 2023, genres: ["Alternative R&B", "Bedroom Pop"], popularity: 12, hues: [250, 300], fictional: true,
    features: { vocal: [0.9, 0.2, 0.6, 0.3, 0.3], instruments: [0.7, 0.3, 0.5, 0.4, 0.2, 0.1], mood: [0.9, 0.2, 0.4, 0.7], sound: [0.6, 0.4, 0.8, 0.8], bpm: 74 },
    vocalDesc: "airy, tired vocals", instrDesc: "dusty keys and synth pads", moodDesc: "heartbroken 3am", soundDesc: "sparse, late-night production" },
  { title: "4am kitchen light", artist: "mirei sun", album: "small hours", year: 2021, genres: ["Bedroom Pop", "Indie Pop"], popularity: 22, hues: [60, 160], fictional: true,
    features: { vocal: [0.9, 0.1, 0.5, 0.2, 0.2], instruments: [0.4, 0.5, 0.6, 0.2, 0.1, 0.1], mood: [0.8, 0.2, 0.6, 0.4], sound: [0.8, 0.2, 0.6, 0.9], bpm: 70 },
    vocalDesc: "whispered, intimate vocals", instrDesc: "upright piano and tape guitar", moodDesc: "lonely, gentle", soundDesc: "lo-fi bedroom production" },
  { title: "Quiet Rooms", artist: "Pale Harbor", album: "Harbor Lights", year: 2009, genres: ["Folk", "Rock"], popularity: 18, hues: [190, 220], fictional: true,
    features: { vocal: [0.7, 0.3, 0.7, 0.3, 0], instruments: [0.1, 0.9, 0.3, 0, 0.4, 0.3], mood: [0.9, 0.2, 0.5, 0.5], sound: [0.4, 0.5, 0.9, 0.7], bpm: 76 },
    vocalDesc: "trembling falsetto", instrDesc: "finger-picked guitar and cello", moodDesc: "grieving, hushed", soundDesc: "roomy, reverb-heavy production" },
  { title: "wilt", artist: "Oslo Fen", album: "wilt (single)", year: 2024, genres: ["Electronic", "Alternative R&B"], popularity: 8, hues: [150, 270], fictional: true,
    features: { vocal: [0.7, 0.2, 0.7, 0.3, 0.7], instruments: [0.9, 0, 0.3, 0.6, 0, 0], mood: [0.8, 0.4, 0.3, 0.8], sound: [0.4, 0.6, 0.8, 0.8], bpm: 78 },
    vocalDesc: "pitched, processed vocals", instrDesc: "glitchy synths and sub bass", moodDesc: "numb, nocturnal", soundDesc: "sparse, sub-heavy production" },
  { title: "Sundial", artist: "Marrow & Ivy", album: "Overgrowth", year: 2005, genres: ["Soul", "Hip-Hop"], popularity: 30, hues: [35, 80], fictional: true,
    features: { vocal: [0.4, 0.5, 0.3, 0.7, 0], instruments: [0.2, 0.4, 0.6, 0.7, 0.3, 0.4], mood: [0.4, 0.5, 0.9, 0.2], sound: [0.6, 0.4, 0.4, 0.5], bpm: 90 },
    vocalDesc: "warm, low vocals", instrDesc: "dusty samples and Rhodes", moodDesc: "warm, easy", soundDesc: "crackly sample-based production" },
];

/** Rough theme tags derived from the hand-written mood descriptor when no editorial themes exist. */
const MOOD_THEMES: [RegExp, string][] = [
  [/heartbr|heartsick/, "heartbreak"], [/longing|yearning|aching|bittersweet/, "longing"], [/lonely/, "loneliness"],
  [/nostalgic/, "nostalgia"], [/romantic|devoted|lovesick/, "love"], [/griev/, "grief"], [/anxious|dread/, "anxiety"],
  [/numb|self-destructive|cold/, "numbness"], [/regret/, "regret"], [/vulnerable|fragile/, "vulnerability"],
  [/hedonistic|hypnotic/, "escapism"], [/brooding|nocturnal|late-night|3am/, "late-night reflection"],
  [/cosy|sweet|tender|gentle|warm|dreamy/, "tenderness"], [/restless/, "restlessness"],
];

/** Sample tracks with no preview, to show the unavailable state honestly. */
const NO_PREVIEW = new Set(["oslo-fen-wilt", "x-japan-endless-rain", "sade-no-ordinary-love"]);
const q = (t: T) => encodeURIComponent(`${t.title} ${t.artist}`);

export const CATALOG: Track[] = raw.map((t) => {
  const id = t.id ?? slug(`${t.artist}-${t.title}`);
  const editorial = !!t.themes?.length;
  return {
    ...t,
    id,
    themes: editorial ? t.themes! : MOOD_THEMES.filter(([re]) => re.test(t.moodDesc)).map(([, th]) => th),
    themeBasis: editorial ? "editorial sample tags (not verified lyric analysis)" : "a hand-written mood descriptor",
    preview: NO_PREVIEW.has(id) ? undefined : { kind: "demo-tone" },
    // Fictional artists have no real destinations, so no links are shown for them.
    links: t.fictional
      ? undefined
      : {
          spotify: `https://open.spotify.com/search/${q(t)}`,
          youtube: `https://www.youtube.com/results?search_query=${q(t)}`,
          appleMusic: `https://music.apple.com/us/search?term=${q(t)}`,
          isSearch: true,
        },
  };
});

export const DEMO_REFERENCE_ID = slug("Joji-past won't leave my bed");

export const ALL_GENRES = Array.from(new Set(CATALOG.flatMap((t) => t.genres))).sort((a, b) => a.localeCompare(b));

export const ALL_ARTISTS = Array.from(new Set(CATALOG.map((t) => t.artist))).sort((a, b) =>
  a.localeCompare(b),
);

export const YEAR_BOUNDS: [number, number] = [Math.min(...CATALOG.map((t) => t.year ?? 9999)), 2026];
