import { Loader2, Pause, Play } from "lucide-react";
import { toggle, usePlayer } from "@/lib/songmatch/player";
import type { Track } from "@/lib/songmatch/types";
import { cn } from "@/lib/utils";
import { AlbumArt } from "./AlbumArt";
import { useItunes } from "@/lib/songmatch/itunes";

/** Artwork that plays/pauses a 30-second preview. Never toggles the result's breakdown. */
export function ArtPreviewButton({ track, className }: { track: Track; className?: string }) {
  const p = usePlayer();
  const real = useItunes(track);
  const current = p.track?.id === track.id;
  const playing = current && p.status === "playing";
  const loading = current && p.status === "loading";

  if (!track.preview && !real?.previewUrl) {
    return (
      <div className={cn("relative shrink-0", className)} title="Preview unavailable">
        <AlbumArt track={track} className="h-full w-full" />
        <span className="absolute inset-x-0 bottom-0 rounded-b-lg bg-background/80 py-0.5 text-center text-[9px] font-medium leading-tight text-muted-foreground">
          Preview unavailable
        </span>
      </div>
    );
  }

  return (
    <button
      type="button"
      onClick={(e) => { e.stopPropagation(); toggle(track); }}
      aria-label={playing ? `Pause preview of ${track.title}` : `Play 30-second preview of ${track.title}`}
      aria-pressed={playing}
      className={cn("group/art relative shrink-0 overflow-hidden rounded-lg", className)}
    >
      <AlbumArt track={track} className="h-full w-full" />
      <span
        className={cn(
          "absolute inset-0 grid place-items-center bg-background/50 transition-opacity",
          playing || loading ? "opacity-100" : "opacity-0 group-hover/art:opacity-100 group-focus-visible/art:opacity-100",
        )}
      >
        <span className="grid h-8 w-8 place-items-center rounded-full bg-primary text-primary-foreground shadow-glow">
          {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : playing ? <Pause className="h-4 w-4" /> : <Play className="ml-0.5 h-4 w-4" />}
        </span>
      </span>
      {current && p.status === "unavailable" && (
        <span className="absolute inset-x-0 bottom-0 bg-background/85 py-0.5 text-center text-[9px] text-muted-foreground">Preview unavailable</span>
      )}
    </button>
  );
}
