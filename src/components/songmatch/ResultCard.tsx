import { useState } from "react";
import { Bookmark, BookmarkCheck, ChevronDown, Users } from "lucide-react";
import { toast } from "sonner";
import { DIMENSIONS, DIMENSION_LABELS, type Recommendation } from "@/lib/songmatch/types";
import { popularityTier } from "@/lib/songmatch/similarity";
import { useSaved } from "@/lib/songmatch/store";
import { AlbumArt } from "./AlbumArt";
import { cn } from "@/lib/utils";

export function ScoreBar({ label, value }: { label: string; value: number }) {
  return (
    <div className="flex items-center gap-2 text-xs">
      <span className="w-24 shrink-0 text-muted-foreground">{label}</span>
      <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-muted" role="presentation">
        <div className="h-full rounded-full bg-primary transition-all duration-500" style={{ width: `${value}%` }} />
      </div>
      <span className="w-8 text-right font-semibold tabular-nums">{value}%</span>
    </div>
  );
}

export function SaveButton({ id, title }: { id: string; title: string }) {
  const [saved, setSaved] = useSaved();
  const on = saved.includes(id);
  return (
    <button
      type="button"
      aria-pressed={on}
      aria-label={on ? `Remove ${title} from saved` : `Save ${title}`}
      onClick={() => {
        setSaved((s) => (on ? s.filter((x) => x !== id) : [...s, id]));
        toast(on ? "Removed from Saved" : "Saved to your shortlist", { description: title });
      }}
      className={cn(
        "grid h-9 w-9 shrink-0 place-items-center rounded-full border transition-all hover:scale-105",
        on ? "border-primary bg-primary text-primary-foreground" : "border-border text-muted-foreground hover:text-foreground",
      )}
    >
      {on ? <BookmarkCheck className="h-4 w-4" /> : <Bookmark className="h-4 w-4" />}
    </button>
  );
}

export function ResultCard({ rec, rank }: { rec: Recommendation; rank: number }) {
  const [open, setOpen] = useState(false);
  const t = rec.track;
  const top = [...DIMENSIONS].sort((a, b) => rec.scores[b] - rec.scores[a]).slice(0, 3);
  return (
    <li className="fade-up group rounded-2xl border border-border bg-card p-3 transition-colors hover:border-primary/30 hover:bg-secondary/60 sm:p-4">
      <div className="flex items-start gap-3 sm:gap-4">
        <span className="w-6 pt-3 text-center font-display text-lg font-bold tabular-nums text-muted-foreground">{rank}</span>
        <AlbumArt track={t} className="h-14 w-14 transition-transform group-hover:scale-105 sm:h-16 sm:w-16" />
        <div className="min-w-0 flex-1">
          <div className="flex items-start gap-3">
            <div className="min-w-0 flex-1">
              <h3 className="truncate text-base font-semibold sm:text-lg">{t.title}</h3>
              <p className="truncate text-sm text-muted-foreground">
                {t.artist}
                {t.album && ` · ${t.album}`}
                {t.year && ` · ${t.year}`}
              </p>
            </div>
            <div className="text-right">
              <div className="font-display text-xl font-bold tabular-nums text-primary sm:text-2xl">{rec.overall}%</div>
              <div className="text-[11px] uppercase tracking-wider text-muted-foreground">match</div>
            </div>
            <SaveButton id={t.id} title={`${t.title} — ${t.artist}`} />
          </div>
          <p className="mt-2 text-sm text-foreground/85">{rec.explanation}</p>
          <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
            {top.map((d) => (
              <span key={d} className="rounded-full bg-accent px-2.5 py-0.5 text-xs font-medium text-accent-foreground">
                {DIMENSION_LABELS[d]} {rec.scores[d]}%
              </span>
            ))}
            <span className="inline-flex items-center gap-1 rounded-full border border-border px-2.5 py-0.5 text-xs text-muted-foreground" title={`Popularity ${t.popularity}/100`}>
              <Users className="h-3 w-3" /> {popularityTier(t.popularity)} · {t.popularity}
            </span>
            <button
              type="button"
              aria-expanded={open}
              onClick={() => setOpen((o) => !o)}
              className="ml-auto inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium text-muted-foreground hover:text-foreground"
            >
              Breakdown <ChevronDown className={cn("h-3.5 w-3.5 transition-transform", open && "rotate-180")} />
            </button>
          </div>
          {open && (
            <div className="fade-up mt-3 grid gap-1.5 rounded-xl bg-background/50 p-3 sm:grid-cols-2 sm:gap-x-6">
              {DIMENSIONS.map((d) => (
                <ScoreBar key={d} label={DIMENSION_LABELS[d]} value={rec.scores[d]} />
              ))}
            </div>
          )}
        </div>
      </div>
    </li>
  );
}
