import { useState } from "react";
import { Languages, RotateCcw, Sparkles } from "lucide-react";
import { Slider } from "@/components/ui/slider";
import { Switch } from "@/components/ui/switch";
import { DEFAULT_WEIGHTS } from "@/lib/songmatch/store";
import { popularityTier } from "@/lib/songmatch/similarity";
import { DIMENSIONS, DIMENSION_HINTS, DIMENSION_LABELS, type Filters, type Weights, YEAR_BOUNDS } from "@/lib/songmatch/types";
import { cn } from "@/lib/utils";

interface Props {
  filters: Filters;
  setFilters: (f: Filters | ((f: Filters) => Filters)) => void;
  weights: Weights;
  setWeights: (w: Weights | ((w: Weights) => Weights)) => void;
  referenceArtist: string;
  artists: string[];
  genres: string[];
  onReset: () => void;
}

const YEAR_PRESETS: { label: string; v: [number, number] }[] = [
  { label: "Any time", v: [...YEAR_BOUNDS] },
  { label: "Last 5 years", v: [YEAR_BOUNDS[1] - 5, YEAR_BOUNDS[1]] },
  { label: "2010s", v: [2010, 2019] },
  { label: "2000s", v: [2000, 2009] },
  { label: "Before 2000", v: [YEAR_BOUNDS[0], 1999] },
];

const Chip = ({ on, children, onClick }: { on: boolean; children: React.ReactNode; onClick: () => void }) => (
  <button
    type="button"
    aria-pressed={on}
    onClick={onClick}
    className={cn(
      "rounded-full border px-3 py-1 text-xs font-medium transition-all",
      on ? "border-primary bg-primary text-primary-foreground" : "border-border text-muted-foreground hover:border-foreground/30 hover:text-foreground",
    )}
  >
    {children}
  </button>
);

const Section = ({ title, hint, children }: { title: string; hint?: string; children: React.ReactNode }) => (
  <section className="border-b border-border py-4 last:border-0">
    <h3 className="text-sm font-semibold">{title}</h3>
    {hint && <p className="mt-0.5 text-xs text-muted-foreground">{hint}</p>}
    <div className="mt-3">{children}</div>
  </section>
);

export function FiltersPanel({ filters: f, setFilters, weights, setWeights, referenceArtist, onReset, artists: ALL_ARTISTS, genres: ALL_GENRES }: Props) {
  const [artistQ, setArtistQ] = useState("");
  const set = (patch: Partial<Filters>) => setFilters((p) => ({ ...p, ...patch }));
  const toggle = (arr: string[], v: string) => (arr.includes(v) ? arr.filter((x) => x !== v) : [...arr, v]);
  const artistMatches = ALL_ARTISTS.filter((a) => a.toLowerCase().includes(artistQ.toLowerCase()));

  return (
    <div>
      <div className="flex items-center justify-between pb-1">
        <h2 className="text-lg font-bold">Tune your matches</h2>
        <button type="button" onClick={onReset} className="inline-flex items-center gap-1.5 rounded-full px-2 py-1 text-xs font-medium text-muted-foreground hover:text-primary">
          <RotateCcw className="h-3.5 w-3.5" /> Reset filters
        </button>
      </div>

      <Section title="What matters most" hint="Priorities change how the overall score is weighted and how results are ranked.">
        <div className="space-y-3.5">
          {DIMENSIONS.map((d) => (
            <div key={d}>
              <div className="mb-1.5 flex justify-between text-xs">
                <span className={cn(weights[d] === 0 && "text-muted-foreground line-through")}>{DIMENSION_LABELS[d]}</span>
                <span className="tabular-nums text-muted-foreground">{weights[d] === 0 ? "Off" : weights[d]}</span>
              </div>
              <p id={`hint-${d}`} className="mb-1.5 text-[11px] leading-snug text-muted-foreground">{DIMENSION_HINTS[d]}</p>
              <Slider aria-describedby={`hint-${d}`} aria-label={`${DIMENSION_LABELS[d]} priority`} value={[weights[d]]} max={100} step={5} onValueChange={([v]) => setWeights((w) => ({ ...w, [d]: v }))} />
            </div>
          ))}
          <button type="button" onClick={() => setWeights(DEFAULT_WEIGHTS)} className="text-xs text-muted-foreground underline-offset-2 hover:text-foreground hover:underline">
            Restore balanced priorities
          </button>
        </div>
      </Section>

      <Section title="Language">
        <label className="flex items-center justify-between gap-3 rounded-xl bg-accent/60 p-3 text-sm">
          <span className="flex items-center gap-2"><Languages className="h-4 w-4 text-primary" /> Same language as your song</span>
          <Switch aria-label="Same language as your song" checked={f.sameLanguage} onCheckedChange={(v) => set({ sameLanguage: v })} />
        </label>
      </Section>

      <Section title="Artist">
        <div className="flex flex-wrap gap-1.5">
          <Chip on={f.artistMode === "any"} onClick={() => set({ artistMode: "any" })}>Any artist</Chip>
          <Chip on={f.artistMode === "exclude-ref"} onClick={() => set({ artistMode: "exclude-ref" })}>Exclude {referenceArtist}</Chip>
          <Chip on={f.artistMode === "choose"} onClick={() => set({ artistMode: "choose" })}>Choose artists</Chip>
        </div>
        {f.artistMode === "choose" && (
          <div className="fade-up mt-3">
            <input
              value={artistQ}
              onChange={(e) => setArtistQ(e.target.value)}
              placeholder="Search artists…"
              aria-label="Search artists"
              className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm placeholder:text-muted-foreground"
            />
            <div className="mt-2 flex max-h-40 flex-wrap gap-1.5 overflow-y-auto">
              {artistMatches.map((a) => (
                <Chip key={a} on={f.artists.includes(a)} onClick={() => set({ artists: toggle(f.artists, a) })}>{a}</Chip>
              ))}
            </div>
          </div>
        )}
      </Section>

      <Section title="Popularity">
        <Slider aria-label="Popularity" value={f.popularity} min={0} max={100} step={5} minStepsBetweenThumbs={1} onValueChange={(v) => set({ popularity: v as [number, number] })} />
        <div className="mt-2 flex justify-between text-[11px] text-muted-foreground">
          <span>Underground</span><span>Emerging</span><span>Mainstream</span>
        </div>
        <p className="mt-1 text-xs text-muted-foreground">
          {popularityTier(f.popularity[0])} ({f.popularity[0]}) → {popularityTier(f.popularity[1])} ({f.popularity[1]})
        </p>
        <label className="mt-3 flex items-center justify-between gap-3 rounded-xl bg-accent/60 p-3 text-sm">
          <span className="flex items-center gap-2"><Sparkles className="h-4 w-4 text-primary" /> Prioritize lesser-known artists</span>
          <Switch checked={f.preferUnderground} onCheckedChange={(v) => set({ preferUnderground: v })} />
        </label>
      </Section>

      <Section title="Genre" hint="Picking a genre also brings in more songs from it with a similar theme.">
        <div className="flex flex-wrap gap-1.5">
          {ALL_GENRES.length === 0 && <p className="text-xs text-muted-foreground">No genre labels for these songs.</p>}
          {ALL_GENRES.map((g) => (
            <Chip key={g} on={f.genres.includes(g)} onClick={() => set({ genres: toggle(f.genres, g) })}>{g}</Chip>
          ))}
        </div>
      </Section>

      <Section title="Release period">
        <div className="mb-3 flex flex-wrap gap-1.5">
          {YEAR_PRESETS.map((p) => (
            <Chip key={p.label} on={f.years[0] === p.v[0] && f.years[1] === p.v[1]} onClick={() => set({ years: p.v })}>{p.label}</Chip>
          ))}
        </div>
        <Slider aria-label="Release year" value={f.years} min={YEAR_BOUNDS[0]} max={YEAR_BOUNDS[1]} step={1} onValueChange={(v) => set({ years: v as [number, number] })} />
        <div className="mt-2 flex justify-between text-xs tabular-nums text-muted-foreground">
          <span>{f.years[0]}</span><span>{f.years[1]}</span>
        </div>
      </Section>
    </div>
  );
}
