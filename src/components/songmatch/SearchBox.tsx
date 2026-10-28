import { useEffect, useId, useState } from "react";
import { Loader2, Search, Shuffle } from "lucide-react";
import { dataSource } from "@/lib/songmatch/data-source";
import type { Track } from "@/lib/songmatch/types";
import { AlbumArt } from "./AlbumArt";
import { cn } from "@/lib/utils";

interface Props {
  onSelect: (t: Track) => void;
  onNotFound: (query: string) => void;
  onSurprise: () => void;
}

export function SearchBox({ onSelect, onNotFound, onSurprise }: Props) {
  const [q, setQ] = useState("");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const listId = useId();
  const [results, setResults] = useState<Track[]>([]);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const term = q.trim();
    if (!term) { setResults([]); setBusy(false); return; }
    let live = true;
    setBusy(true);
    const h = setTimeout(() => {
      dataSource.searchTracks(term).then(
        (r) => { if (live) { setResults(r); setFailed(false); setBusy(false); } },
        () => { if (live) { setResults([]); setFailed(true); setBusy(false); } },
      );
    }, 250);
    return () => { live = false; clearTimeout(h); };
  }, [q]);
  const show = open && q.trim().length > 0;

  const pick = (t: Track) => {
    onSelect(t);
    setQ("");
    setOpen(false);
  };
  const submit = () => {
    if (!q.trim() || busy) return;
    const exact = results.find((r) => {
      const n = q.trim().toLowerCase();
      return r.title.toLowerCase() === n || `${r.title} ${r.artist}`.toLowerCase() === n;
    });
    if (exact || results.length === 1) return pick((exact ?? results[0])!);
    if (results.length && open) return pick((results[active] ?? results[0])!);
    setOpen(false);
    onNotFound(q.trim());
  };

  return (
    <div className="relative w-full">
      <form
        role="search"
        onSubmit={(e) => { e.preventDefault(); submit(); }}
        className="flex items-center gap-2 rounded-2xl border border-border bg-card p-2 shadow-glow transition-colors focus-within:border-primary/60"
      >
        <Search className="ml-2 h-5 w-5 shrink-0 text-muted-foreground" aria-hidden />
        <input
          value={q}
          onChange={(e) => { setQ(e.target.value); setOpen(true); setActive(0); }}
          onFocus={() => setOpen(true)}
          onBlur={() => setTimeout(() => setOpen(false), 120)}
          onKeyDown={(e) => {
            if (!show || !results.length) return;
            if (e.key === "ArrowDown") { e.preventDefault(); setActive((a) => (a + 1) % results.length); }
            if (e.key === "ArrowUp") { e.preventDefault(); setActive((a) => (a - 1 + results.length) % results.length); }
            if (e.key === "Escape") setOpen(false);
          }}
          placeholder="Song title, artist, or both…"
          aria-label="Search for a song"
          role="combobox"
          aria-expanded={show}
          aria-controls={listId}
          aria-autocomplete="list"
          className="min-w-0 flex-1 bg-transparent py-2 text-base text-foreground placeholder:text-muted-foreground focus:outline-none sm:text-lg"
          style={{ outline: "none" }}
        />
        <button type="submit" className="rounded-xl bg-primary px-4 py-2.5 text-sm font-bold text-primary-foreground transition-transform hover:scale-[1.03] active:scale-95 sm:px-6">
          Match
        </button>
      </form>
      <div className="mt-3 flex justify-center">
        <button type="button" onClick={onSurprise} className="inline-flex items-center gap-2 rounded-full px-3 py-1.5 text-sm text-muted-foreground transition-colors hover:text-primary">
          <Shuffle className="h-4 w-4" /> Surprise me
        </button>
      </div>
      {show && (
        <ul id={listId} role="listbox" className="fade-up absolute inset-x-0 top-[4.25rem] z-30 overflow-hidden rounded-2xl border border-border bg-popover p-1.5 shadow-2xl">
          {busy && results.length === 0 ? (
            <li className="flex items-center gap-2 px-3 py-3 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" /> Searching…</li>
          ) : failed ? (
            <li className="px-3 py-3 text-sm text-muted-foreground">Search is unavailable right now. Please try again.</li>
          ) : results.length === 0 ? (
            <li className="px-3 py-3 text-sm text-muted-foreground">No songs found. Check the spelling or try the artist name.</li>
          ) : (
            results.map((t, i) => (
              <li key={t.id} role="option" aria-selected={i === active}>
                <button
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => pick(t)}
                  onMouseEnter={() => setActive(i)}
                  className={cn("flex w-full items-center gap-3 rounded-xl p-2 text-left", i === active && "bg-secondary")}
                >
                  <AlbumArt track={t} className="h-10 w-10" />
                  <span className="min-w-0">
                    <span className="block truncate font-semibold">{t.title}</span>
                    <span className="block truncate text-sm text-muted-foreground">{t.artist}{t.album ? ` · ${t.album}` : ""}</span>
                  </span>
                </button>
              </li>
            ))
          )}
        </ul>
      )}
    </div>
  );
}
