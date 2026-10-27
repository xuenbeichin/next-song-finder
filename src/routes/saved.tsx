import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowLeft, Bookmark } from "lucide-react";
import { AlbumArt } from "@/components/songmatch/AlbumArt";
import { SaveButton } from "@/components/songmatch/ResultCard";
import { BRAND } from "@/lib/songmatch/brand";
import { dataSource } from "@/lib/songmatch/data-source";
import { popularityTier } from "@/lib/songmatch/similarity";
import { useSaved } from "@/lib/songmatch/store";

export const Route = createFileRoute("/saved")({
  head: () => ({
    meta: [
      { title: `Saved songs — ${BRAND.name}` },
      { name: "description", content: "Your shortlist of songs saved while discovering." },
      { property: "og:title", content: `Saved songs — ${BRAND.name}` },
      { property: "og:description", content: "Your shortlist of songs saved while discovering." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Saved,
});

function Saved() {
  const [saved, setSaved] = useSaved();
  const tracks = saved.map((id) => dataSource.getTrack(id)).filter((t) => !!t);
  return (
    <main className="mx-auto max-w-3xl px-4 py-12 sm:px-6">
      <Link to="/" className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="h-4 w-4" /> Back to discovery
      </Link>
      <div className="mt-4 flex items-end justify-between">
        <div>
          <h1 className="text-4xl font-extrabold tracking-tight">Saved</h1>
          <p className="mt-1 text-muted-foreground">{tracks.length} {tracks.length === 1 ? "song" : "songs"} on your shortlist · kept on this device</p>
        </div>
        {tracks.length > 0 && (
          <button type="button" onClick={() => setSaved([])} className="text-sm text-muted-foreground hover:text-destructive">Clear all</button>
        )}
      </div>
      {tracks.length === 0 ? (
        <div className="mt-10 grid place-items-center rounded-2xl border border-dashed border-border px-6 py-16 text-center">
          <div className="mb-3 grid h-12 w-12 place-items-center rounded-full bg-secondary text-muted-foreground"><Bookmark className="h-5 w-5" /></div>
          <p className="font-semibold">Nothing saved yet</p>
          <p className="mt-1 text-sm text-muted-foreground">Tap the bookmark on any recommendation to keep it here.</p>
          <Link to="/" className="mt-4 rounded-full bg-primary px-4 py-2 text-sm font-bold text-primary-foreground">Start discovering</Link>
        </div>
      ) : (
        <ul className="mt-8 space-y-2.5">
          {tracks.map((t) => (
            <li key={t.id} className="fade-up flex items-center gap-4 rounded-2xl border border-border bg-card p-3 transition-colors hover:bg-secondary/60">
              <AlbumArt track={t} className="h-14 w-14" />
              <div className="min-w-0 flex-1">
                <p className="truncate font-semibold">{t.title}</p>
                <p className="truncate text-sm text-muted-foreground">{t.artist}{t.year && ` · ${t.year}`} · {popularityTier(t.popularity)}</p>
              </div>
              <Link to="/" search={{ ref: t.id }} className="hidden rounded-full border border-border px-3 py-1.5 text-xs font-medium hover:border-primary/50 hover:text-primary sm:inline-block">
                Find similar
              </Link>
              <SaveButton id={t.id} title={`${t.title} — ${t.artist}`} />
            </li>
          ))}
        </ul>
      )}
    </main>
  );
}
