import type { CSSProperties } from "react";
import { cn } from "@/lib/utils";
import type { Track } from "@/lib/songmatch/types";

export function AlbumArt({ track, className }: { track: Track; className?: string }) {
  const style = { "--h1": track.hues[0], "--h2": track.hues[1] } as CSSProperties;
  return (
    <div
      aria-hidden
      style={style}
      className={cn("art-tile relative grid shrink-0 place-items-center overflow-hidden rounded-lg", className)}
    >
      <span className="font-display text-lg font-bold text-foreground/80 mix-blend-overlay">
        {track.title.slice(0, 1).toUpperCase()}
      </span>
    </div>
  );
}
