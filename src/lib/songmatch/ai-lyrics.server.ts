import { THEMES } from "./lyric-themes";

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

export async function aiReadLyrics(text: string, title: string, artist: string): Promise<AiReading | null> {
  const key = process.env["LOVABLE_API_KEY"];
  if (!key) return null;
  try {
    const res = await fetch("https://ai.gateway.lovable.dev/v1/responses", {
      method: "POST",
      headers: { "Content-Type": "application/json", "Lovable-API-Key": key, Authorization: `Bearer ${key}`, "X-Lovable-AIG-SDK": "fetch" },
      body: JSON.stringify({
        model: "openai/gpt-6-astra",
        stream: true,
        store: false,
        reasoning: { effort: "low" },
        instructions:
          "You read song lyrics (any language) and say what the song is about, including metaphors. Always pick the 1-3 listed themes that fit best, most central first. Never quote lyrics.",
        input: `Song: "${title}" by ${artist}\n\nLyrics:\n${text.slice(0, 6000)}`,
        text: { format: { type: "json_schema", name: "lyric_reading", strict: true, schema } },
      }),
    });
    if (!res.ok || !res.body) { console.error("AI lyrics failed", res.status, await res.text().catch(() => "")); return null; }
    const reader = res.body.getReader();
    const dec = new TextDecoder();
    let buf = "", out = "";
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      buf += dec.decode(value, { stream: true });
      let i;
      while ((i = buf.indexOf("\n")) >= 0) {
        const line = buf.slice(0, i).trim(); buf = buf.slice(i + 1);
        if (!line.startsWith("data:")) continue;
        const d = line.slice(5).trim();
        if (d === "[DONE]") continue;
        try {
          const ev = JSON.parse(d) as { type?: string; delta?: string };
          if (ev.type === "response.output_text.delta" && ev.delta) out += ev.delta;
        } catch { /* partial */ }
      }
    }
    const j = JSON.parse(out) as AiReading;
    const themes = j.themes.filter((t) => THEME_NAMES.includes(t)).slice(0, 3);
    return { themes, valence: Math.max(-1, Math.min(1, Math.round(j.valence * 100) / 100)), about: j.about.slice(0, 120) };
  } catch (e) {
    console.error("AI lyrics error", String(e));
    return null;
  }
}
