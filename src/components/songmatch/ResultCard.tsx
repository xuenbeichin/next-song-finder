import { Bookmark, BookmarkCheck, ChevronDown, ExternalLink, Users } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { dataSource } from "@/lib/songmatch/data-source";
import { DIMENSIONS, DIMENSION_LABELS, type Recommendation, type StreamingLinks, type Track } from "@/lib/songmatch/types";
import { popularityTier } from "@/lib/songmatch/similarity";
import { useSaved } from "@/lib/songmatch/store";
import { ArtPreviewButton } from "./ArtPreviewButton";
import { ConfidenceBadge } from "./ConfidenceBadge";
import { cn } from "@/lib/utils";
import type { TimbreInfo } from "@/lib/songmatch/timbre";

export function ScoreBar({ label, value }: { label: string; value: number }) {
  return (
    <div className="flex items-center gap-2 text-xs">
      <span className="w-36 shrink-0 font-medium">{label}</span>
      <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-muted" role="presentation">
        <div className="h-full rounded-full bg-primary transition-all duration-500" style={{ width: `${value}%` }} />
      </div>
      <span className="w-9 text-right font-semibold tabular-nums">{value}%</span>
    </div>
  );
}

export function SaveButton({ track }: { track: Track }) {
  const [saved, setSaved] = useSaved();
  const id = track.id;
  const title = `${track.title} — ${track.artist}`;
  const on = saved.some((t) => t.id === id);
  return (
    <button
      type="button"
      aria-pressed={on}
      aria-label={on ? `Remove ${title} from saved` : `Save ${title}`}
      onClick={(e) => {
        e.stopPropagation();
        setSaved((s) => (on ? s.filter((x) => x.id !== id) : [...s, track]));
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

const SERVICES: { key: keyof StreamingLinks; label: string }[] = [
  { key: "deezer", label: "Open in Deezer" },
  { key: "spotify", label: "Open in Spotify" },
  { key: "youtube", label: "Open on YouTube" },
  { key: "appleMusic", label: "Open in Apple Music" },
];

export function ListenLinks({ links }: { links?: StreamingLinks | undefined }) {
  const avail = SERVICES.filter((s) => links?.[s.key]);
  if (!avail.length) return <p className="text-xs text-muted-foreground">No listening links available for this song.</p>;
  return (
    <div>
      <div className="flex flex-wrap gap-1.5">
        {avail.map((s) => (
          <a
            key={s.key}
            href={links![s.key]}
            target="_blank"
            rel="noopener noreferrer"
            onClick={(e) => e.stopPropagation()}
            className="inline-flex items-center gap-1.5 rounded-full border border-border px-3 py-1 text-xs font-medium hover:border-primary/50 hover:text-primary"
          >
            {s.label} <ExternalLink className="h-3 w-3" />
          </a>
        ))}
      </div>
      {links?.spotify && <p className="mt-1 text-[11px] text-muted-foreground">Deezer opens the exact song. Spotify, YouTube and Apple Music open a search for it.</p>}
    </div>
  );
}

export function ResultCard({ rec, rank, open, onToggle }: { rec: Recommendation; rank: number; open: boolean; onToggle: () => void }) {
  const t = rec.track;
  const panelId = `breakdown-${t.id}`;
  return (
    <li
      className={cn(
        "fade-up rounded-2xl border bg-card p-3 transition-colors sm:p-4",
        open ? "border-primary/50 bg-secondary/60" : "border-border hover:border-primary/30 hover:bg-secondary/40",
      )}
    >
      <div className="flex items-start gap-3 sm:gap-4">
        <span className="w-6 pt-3 text-center font-display text-lg font-bold tabular-nums text-muted-foreground">{rank}</span>
        <ArtPreviewButton track={t} className="h-14 w-14 sm:h-16 sm:w-16" />
        <button
          type="button"
          aria-expanded={open}
          aria-controls={panelId}
          onClick={onToggle}
          className="min-w-0 flex-1 rounded-lg text-left"
        >
          <div className="flex items-start gap-3">
            <div className="min-w-0 flex-1">
              <h3 className="truncate text-base font-semibold sm:text-lg">{t.title}</h3>
              <p className="truncate text-sm text-muted-foreground">
                {t.artist}{t.album && ` · ${t.album}`}{t.year && ` · ${t.year}`}
              </p>
            </div>
            <div className="text-right">
              <div className="font-display text-xl font-bold tabular-nums text-primary sm:text-2xl">{rec.overall}%</div>
              <div className="text-[11px] uppercase tracking-wider text-muted-foreground">match</div>
            </div>
          </div>
          <p className="mt-2 text-sm text-foreground/85">{rec.explanation}</p>
          {rec.listenWhen && (
            <p className="mt-1 text-sm italic text-primary/90">
              {rec.listenWhen} <span className="not-italic text-[11px] text-muted-foreground">· {t.lyrics?.status === "found" && (t.lyrics.themes.length || t.lyrics.valence) ? (t.lyrics.basis === "ai" ? "AI reading of the lyrics" : "inferred from lyrics") : t.lyrics?.status === "instrumental" ? "instrumental" : "based on tempo"}</span>
            </p>
          )}
          <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
            {DIMENSIONS.map((d) => (
              <span key={d} className="rounded-full bg-accent px-2.5 py-0.5 text-xs font-medium text-accent-foreground">
                {DIMENSION_LABELS[d]} {rec.scores[d]}%
              </span>
            ))}
            <span className="inline-flex items-center gap-1 rounded-full border border-border px-2.5 py-0.5 text-xs text-muted-foreground">
              <Users className="h-3 w-3" /> {popularityTier(t.popularity)} · {t.popularity}
            </span>
            <ChevronDown className={cn("ml-auto h-4 w-4 text-muted-foreground transition-transform", open && "rotate-180")} aria-hidden />
          </div>
        </button>
        <SaveButton track={t} />
      </div>
      {open && (
        <div id={panelId} className="fade-up mt-3 space-y-3 rounded-xl bg-background/50 p-3 sm:ml-[6.5rem]">
          <p className="text-xs text-muted-foreground">Each category measures a different kind of similarity — a song can share a theme but differ in genre or composition. {rec.foundVia}</p>
          {DIMENSIONS.map((d) => (
            <div key={d} className="space-y-1">
              <ScoreBar label={DIMENSION_LABELS[d]} value={rec.scores[d]} />
              <div className="flex flex-wrap items-center gap-2 pl-0 sm:pl-[9.5rem]">
                <p className="text-xs text-foreground/85">{rec.details[d].text}</p>
                <ConfidenceBadge level={rec.details[d].confidence} basis={rec.details[d].basis} />
              </div>
            </div>
          ))}
          <Instruments track={t} />
          <div className="border-t border-border pt-3">
            <ListenLinks links={t.links} />
          </div>
        </div>
      )}
    </li>
  );
}

type Credits = { instruments: string[]; recordingId: string | null } | null;

/**
 * Instrumentation, two strictly separate tiers:
 * 1. Verified credits from MusicBrainz.
 * 2. Only if no credits: an in-browser scan of the 30s preview, labeled as an estimate.
 * Informational only — never used in any score.
 */
export function Instruments({ track, compact }: { track: Track; compact?: boolean }) {
  const [credits, setCredits] = useState<Credits | undefined>(undefined);
  const [scan, setScan] = useState<TimbreInfo | undefined>(undefined);
  useEffect(() => {
    let live = true;
    setCredits(undefined); setScan(undefined);
    dataSource.getInstruments(track).then((r) => live && setCredits(r), () => live && setCredits(null));
    return () => { live = false; };
  }, [track.id]);
  const uncataloged = credits === null || (credits !== undefined && credits.instruments.length === 0);
  useEffect(() => {
    if (!uncataloged || !track.previewUrl) return;
    let live = true;
    import("@/lib/songmatch/timbre-analyzer").then(({ scanTimbre }) => scanTimbre(track.id, track.previewUrl)).then(
      (r) => live && setScan(r), () => live && setScan({ status: "unavailable" }),
    );
    return () => { live = false; };
  }, [uncataloged, track.id, track.previewUrl]);

  const wrap = cn("space-y-2 text-xs", !compact && "border-t border-border pt-3");
  if (credits === undefined) return <div className={wrap}><span className="text-muted-foreground">Looking up instrument credits…</span></div>;

  if (!uncataloged) {
    const link = credits!.recordingId ? `https://musicbrainz.org/recording/${credits!.recordingId}` : track.isrc ? `https://musicbrainz.org/isrc/${track.isrc}` : null;
    return (
      <div className={wrap}>
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-medium">Verified credits:</span>
          <span>{credits!.instruments.join(", ")}</span>
          <ConfidenceBadge level="verified" basis="Performer credits listed for this exact recording in MusicBrainz, an open, community-edited music encyclopedia. Coverage varies; an instrument missing here may still be on the song." />
        </div>
        {link && <a href={link} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-muted-foreground underline-offset-2 hover:text-foreground hover:underline">Source: MusicBrainz credits <ExternalLink className="h-3 w-3" /></a>}
      </div>
    );
  }

  return (
    <div className={wrap}>
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-medium">Verified credits:</span>
        <span className="text-muted-foreground">Not cataloged — MusicBrainz has no instrument credits for this recording.</span>
      </div>
      {!track.previewUrl ? (
        <p className="text-muted-foreground">Instrumentation unavailable.</p>
      ) : (
        <div className="rounded-md border border-dashed border-border p-2">
          <div className="mb-1 flex flex-wrap items-center gap-2">
            <span className="font-medium">Estimated Acoustic Profile (In-Browser AI Scan)</span>
            <ConfidenceBadge level="estimated" basis="Worked out in your browser from the 30-second preview's sound spectrum. It names broad sound families, not specific credited instruments, and can be wrong. The audio never leaves your device, and this does not affect any match score." />
          </div>
          {scan === undefined ? <span className="text-muted-foreground">Scanning the preview…</span>
            : scan.status === "found" ? <span>{scan.detected.map((d) => d.name).join(" · ")}</span>
            : <span className="text-muted-foreground">Instrumentation unavailable — the preview couldn't be read clearly.</span>}
        </div>
      )}
    </div>
  );
}
