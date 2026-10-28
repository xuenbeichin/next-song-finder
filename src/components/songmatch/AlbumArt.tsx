import { useState, type CSSProperties } from "react";
import { cn } from "@/lib/utils";
import type { Track } from "@/lib/songmatch/types";

const hue = (s: string) => [...s].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 360, 7);

/** Real album cover from the catalog; plain colour tile only while missing. */
export function AlbumArt({ track, className }: { track: Track; className?: string }) {
  const h = hue(track.albumId ?? track.id);
  const style = { "--h1": h, "--h2": (h + 60) % 360 } as CSSProperties;
  const [failed, setFailed] = useState(false);
  const src = !failed ? track.artworkUrl : null;
  return (
    <div aria-hidden style={style} className={cn("art-tile relative grid shrink-0 place-items-center overflow-hidden rounded-lg", className)}>
      <span className="font-display text-lg font-bold text-foreground/80 mix-blend-overlay">{track.title.slice(0, 1).toUpperCase()}</span>
      {src && <img src={src} alt="" loading="lazy" onError={() => setFailed(true)} className="absolute inset-0 h-full w-full object-cover" />}
    </div>
  );
}
