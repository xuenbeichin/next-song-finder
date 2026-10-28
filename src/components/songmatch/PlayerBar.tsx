import { Pause, Play, Square, X } from "lucide-react";
import { Slider } from "@/components/ui/slider";
import { dismiss, pause, resume, seek, stop, usePlayer } from "@/lib/songmatch/player";
import { AlbumArt } from "./AlbumArt";

const fmt = (s: number) => `0:${String(Math.floor(s)).padStart(2, "0")}`;

/** Persistent bottom bar for the current 30-second preview. */
export function PlayerBar() {
  const p = usePlayer();
  if (!p.track) return null;
  const t = p.track;
  const active = p.status !== "unavailable";
  return (
    <>
      <div aria-hidden className="h-20" />
      <div
        role="region"
        aria-label="Preview player"
        className="fixed inset-x-0 bottom-0 z-40 border-t border-border bg-popover/95 pb-[env(safe-area-inset-bottom)] backdrop-blur"
      >
        <div className="mx-auto flex max-w-7xl items-center gap-3 px-3 py-2 sm:px-6">
          <AlbumArt track={t} className="h-11 w-11" />
          <div className="min-w-0 flex-1 sm:max-w-56 sm:flex-none">
            <p className="truncate text-sm font-semibold">{t.title}</p>
            <p className="truncate text-xs text-muted-foreground">
              {t.artist}
              {p.demo && <span className="ml-1.5 rounded bg-accent px-1 py-px text-[10px] font-semibold uppercase text-accent-foreground">Demo tone</span>}
            </p>
          </div>
          {active ? (
            <>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => (p.status === "playing" ? pause() : resume())}
                  disabled={p.status === "loading"}
                  aria-label={p.status === "playing" ? "Pause preview" : "Play preview"}
                  className="grid h-9 w-9 place-items-center rounded-full bg-primary text-primary-foreground disabled:opacity-60"
                >
                  {p.status === "playing" ? <Pause className="h-4 w-4" /> : <Play className="ml-0.5 h-4 w-4" />}
                </button>
                <button type="button" onClick={stop} aria-label="Stop preview" className="grid h-8 w-8 place-items-center rounded-full text-muted-foreground hover:text-foreground">
                  <Square className="h-3.5 w-3.5" />
                </button>
              </div>
              <div className="hidden flex-1 items-center gap-2 text-xs tabular-nums text-muted-foreground sm:flex">
                <span className="w-8 text-right">{fmt(p.time)}</span>
                <Slider
                  aria-label="Preview position"
                  value={[p.time]}
                  max={p.duration}
                  step={0.5}
                  disabled={!p.seekable}
                  onValueChange={([v]) => seek(v ?? 0)}
                  className="flex-1"
                />
                <span className="w-8">{fmt(p.duration)}</span>
              </div>
              <span className="hidden text-[11px] text-muted-foreground md:inline">
                {p.status === "stopped" ? "Stopped" : p.status === "loading" ? "Loading…" : p.demo ? "Placeholder, not the song" : "30s preview"}
              </span>
            </>
          ) : (
            <p className="flex-1 text-xs text-muted-foreground">Preview unavailable for this song.</p>
          )}
          <button type="button" onClick={dismiss} aria-label="Close player" className="grid h-8 w-8 place-items-center rounded-full text-muted-foreground hover:text-foreground">
            <X className="h-4 w-4" />
          </button>
        </div>
        {active && (
          <div className="h-0.5 bg-muted sm:hidden" role="progressbar" aria-label="Preview progress" aria-valuemin={0} aria-valuemax={p.duration} aria-valuenow={Math.round(p.time)}>
            <div className="h-full bg-primary" style={{ width: `${(p.time / p.duration) * 100}%` }} />
          </div>
        )}
      </div>
    </>
  );
}
