import { THEMES } from "./lyric-themes";
import { GatewayError, streamResponse } from "@lovable.dev/ai-gateway";
import { ProcessingPaused, SongBlocked } from "./provider-pacing.server";

/**
 * AI reading of lyric text (any language, metaphors included) via Lovable AI Gateway.
 * Lyrics stay on the server; only theme labels, a valence and a short "about" line come back.
 */
export type AiReading = { themes: string[]; valence: number; about: string };

const THEME_NAMES = Object.keys(THEMES);

const schema = {
  type: "object",
  additionalProperties: false,
  required: ["themes", "valence", "about"],
  properties: {
    themes: { type: "array", items: { type: "string", enum: THEME_NAMES }, description: "1-3 themes, most central first" },
    valence: { type: "number", description: "-1 very dark/sad … +1 very bright/happy" },
    about: { type: "string", description: "What the song is about in under 12 English words, no quotes from the lyrics" },
  },
};

/** Account-level AI outages (credits, access) that must never stop song matching. */
const OUTAGE_CODES = new Set(["payment_required", "permission_denied", "configuration_error", "authentication_error"]);
let aiOffUntil = 0;

export function isAiOutage(e: { code: string; outcome?: string }) {
  return OUTAGE_CODES.has(e.code) && e.outcome !== "unknown";
}

export async function aiReadLyrics(text: string, title: string, artist: string): Promise<AiReading | "declined" | "unavailable" | null> {
  // While the AI is unavailable to the account, songs use the word-list reading instead of waiting.
  if (Date.now() < aiOffUntil) return "unavailable";
  try {
    const stream = await streamResponse({
        model: "openai/gpt-6-astra",
        // The SDK enforces store:false; callers cannot override retention.
        reasoning: { effort: "low" },
        instructions:
          "You read song lyrics (any language) and say what the song is about, including metaphors. Always pick the 1-3 listed themes that fit best, most central first. Never quote lyrics.",
        input: `Song: "${title}" by ${artist}\n\nLyrics:\n${text.slice(0, 6000)}`,
        text: { format: { type: "json_schema", name: "lyric_reading", strict: true, schema } },
    });
    let out = "";
    for await (const event of stream) {
      if (event.type === "response.output_text.delta") out += event.delta;
      if (event.type === "response.refusal.delta") throw new SongBlocked("lyric_reading_declined");
    }
    let j: AiReading;
    // A plain-text refusal instead of JSON is a definitive answer for this song, not a temporary failure.
    try { j = JSON.parse(out) as AiReading; } catch { return out.trim() ? "declined" : null; }
    if (!Array.isArray(j.themes) || typeof j.valence !== "number" || typeof j.about !== "string") return "declined";
    const themes = j.themes.filter((t) => THEME_NAMES.includes(t)).slice(0, 3);
    return { themes, valence: Math.max(-1, Math.min(1, Math.round(j.valence * 100) / 100)), about: j.about.slice(0, 120) };
  } catch (e) {
    if (e instanceof GatewayError && isAiOutage(e)) {
      aiOffUntil = Date.now() + 10 * 60_000;
      console.error("AI lyric reading unavailable; using word list", e.code);
      return "unavailable";
    }
    if (e instanceof GatewayError || e instanceof ProcessingPaused || e instanceof SongBlocked) throw e;
    console.error("AI lyrics error", String(e));
    return null;
  }
}
