import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useMemo, useRef, useState } from "react";
import { AlertTriangle, SearchX, SlidersHorizontal, X } from "lucide-react";
import { Sheet, SheetContent, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { ArtPreviewButton } from "@/components/songmatch/ArtPreviewButton";
import { ConfidenceBadge, ConfidenceLegend } from "@/components/songmatch/ConfidenceBadge";
import { FiltersPanel } from "@/components/songmatch/FiltersPanel";
import { Instruments, ResultCard, SaveButton } from "@/components/songmatch/ResultCard";
import { SearchBox } from "@/components/songmatch/SearchBox";
import { BRAND } from "@/lib/songmatch/brand";
import { dataSource } from "@/lib/songmatch/data-source";
import { applyFilters, popularityTier, recommend } from "@/lib/songmatch/similarity";
import { DEFAULT_FILTERS, addHistory, clearHistory, useFilters, useHistory, useSaved, useWeights } from "@/lib/songmatch/store";
import { CHORD_BASIS } from "@/lib/songmatch/similarity";
import { PATTERNS, mainLoop, type ChordInfo } from "@/lib/songmatch/chords";
import type { TimbreInfo } from "@/lib/songmatch/timbre";
import { moodLabel } from "@/lib/songmatch/lyric-themes";
import { DIMENSIONS, DIMENSION_LABELS, type Filters, type SortKey, type StyleTags, type Track, YEAR_BOUNDS } from "@/lib/songmatch/types";

export const Route = createFileRoute("/")({
  validateSearch: (s: Record<string, unknown>): { ref?: string } => (typeof s["ref"] === "string" || typeof s["ref"] === "number" ? { ref: String(s["ref"]) } : {}),
  head: () => ({
    meta: [
      { title: `${BRAND.name} — Find songs like the ones you love` },
      { name: "description", content: BRAND.tagline + " Ranked matches by theme, genre and musical composition." },
      { property: "og:title", content: `${BRAND.name} — Find songs like the ones you love` },
      { property: "og:description", content: BRAND.tagline },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Discover,
});

const PAGE = 10;

const SORTS: { v: SortKey; label: string }[] = [
  { v: "best", label: "Best overall match" },
  { v: "genre", label: "Best genre match" },
  { v: "theme", label: "Closest theme" },
  { v: "composition", label: "Closest composition" },
  { v: "underground", label: "Most underground" },
  { v: "popular", label: "Most popular" },
  { v: "newest", label: "Newest" },
  { v: "oldest", label: "Oldest" },
];

function Discover() {
  const { ref } = Route.useSearch();
  const navigate = useNavigate({ from: "/" });
  const [reference, setReference] = useState<Track | null>(null);
  const [refError, setRefError] = useState(false);
  const [filters, setFilters] = useFilters();
  const [weights, setWeights] = useWeights();
  const [candidates, setCandidates] = useState<Track[] | null>(null);
  const [error, setError] = useState(false);
  const [notFound, setNotFound] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [openId, setOpenId] = useState<string | null>(null);
  const [shown, setShown] = useState(PAGE);
  const [lyricsDone, setLyricsDone] = useState(0);
  const [lyricsTotal, setLyricsTotal] = useState(0);
  const [loadingExtra, setLoadingExtra] = useState(false);
  const [history] = useHistory();
  const [saved] = useSaved();

  // Load the reference song from the address; new visitors start with just the search bar.
  useEffect(() => {
    let live = true;
    setRefError(false);
    if (!ref) { setReference(null); setCandidates(null); return; }
    const p = dataSource.getTrack(ref);
    p.then(
      (t) => { if (!live) return; if (t) setReference(t); else setRefError(true); },
      () => live && setRefError(true),
    );
    return () => { live = false; };
  }, [ref, attempt]);

  // Lyrics are read in small batches; theme scores fill in as they arrive.
  const readLyrics = async (ts: Track[], live: () => boolean) => {
    for (let i = 0; i < ts.length && live(); i += 10) {
      const batch = ts.slice(i, i + 10).filter((t) => !t.lyrics);
      const got = batch.length ? await dataSource.lyrics(batch).catch(() => ({} as Record<string, never>)) : {};
      if (!live()) return;
      setCandidates((prev) => prev && prev.map((t) => (got[t.id] ? { ...t, lyrics: got[t.id] } : t)));
      setLyricsDone((n) => n + batch.length);
    }
  };

  useEffect(() => {
    if (!reference) return;
    let live = true;
    setCandidates(null);
    setError(false);
    setLyricsDone(0);
    setLyricsTotal(0);
    dataSource.getCandidates(reference).then(
      (c) => {
        if (!live) return;
        setCandidates(c);
        const todo = c.filter((t) => !t.lyrics);
        setLyricsDone(0); setLyricsTotal(todo.length);
        void readLyrics(todo, () => live);
      },
      () => live && setError(true),
    );
    return () => { live = false; };
  }, [reference?.id, attempt]);

  // Picking a genre also pulls in more same-theme songs from that genre — merged in place, no reload.
  const extraGenres = filters.genres.filter((g) => !reference?.genres.includes(g)).slice(0, 3).sort();
  const extraKey = extraGenres.join("|");
  const loaded = candidates !== null;
  useEffect(() => {
    if (!reference || !loaded || !extraKey) return;
    let live = true;
    setLoadingExtra(true);
    dataSource.getCandidates(reference, extraGenres).then(
      (c) => {
        if (!live) return;
        let added: Track[] = [];
        setCandidates((prev) => {
          if (!prev) return prev;
          const have = new Set(prev.map((t) => t.id));
          added = c.filter((t) => !have.has(t.id));
          return [...prev, ...added];
        });
        setLoadingExtra(false);
        queueMicrotask(() => {
          const todo = added.filter((t) => !t.lyrics);
          setLyricsTotal((n) => n + todo.length);
          void readLyrics(todo, () => live);
        });
      },
      () => live && setLoadingExtra(false),
    );
    return () => { live = false; };
  }, [reference?.id, extraKey, loaded]);

  // Estimate chords from previews: the reference first, then candidates in list order.
  const [chordMap, setChordMap] = useState<Record<string, ChordInfo>>({});
  useEffect(() => {
    if (!reference) return;
    let live = true;
    void import("@/lib/songmatch/chord-analyzer").then(({ analyseChords }) => {
      const ts = [reference, ...(candidates ?? [])];
      ts.forEach((t) => {
        if (chordMap[t.id]) return;
        void analyseChords(t.id, t.previewUrl).then((info) => live && setChordMap((m) => (m[t.id] ? m : { ...m, [t.id]: info })));
      });
    });
    return () => { live = false; };
  }, [reference?.id, candidates?.length]);
  // Scan sound texture from previews too; it feeds the Musical composition score.
  const [timbreMap, setTimbreMap] = useState<Record<string, TimbreInfo>>({});
  useEffect(() => {
    if (!reference) return;
    let live = true;
    void import("@/lib/songmatch/timbre-analyzer").then(({ scanTimbre }) => {
      [reference, ...(candidates ?? [])].forEach((t) => {
        if (timbreMap[t.id]) return;
        void scanTimbre(t.id, t.previewUrl).then((info) => live && setTimbreMap((m) => (m[t.id] ? m : { ...m, [t.id]: info })));
      });
    });
    return () => { live = false; };
  }, [reference?.id, candidates?.length]);
  // Community style tags (MusicBrainz) sharpen genre scores; looked up in small batches, reference first.
  const [styleMap, setStyleMap] = useState<Record<string, StyleTags | null>>({});
  useEffect(() => {
    if (!reference) return;
    let live = true;
    const todo = [reference, ...(candidates ?? [])].filter((t) => t.isrc && !(t.id in styleMap));
    void (async () => {
      for (let i = 0; i < todo.length && live; i += 10) {
        const got = await dataSource.styleTags(todo.slice(i, i + 10)).catch(() => null);
        if (got && live) setStyleMap((m) => ({ ...got, ...m }));
      }
    })();
    return () => { live = false; };
  }, [reference?.id, candidates?.length]);
  const withChords = (t: Track): Track => {
    const c = chordMap[t.id], tb = timbreMap[t.id];
    const st = t.id in styleMap ? { style: styleMap[t.id] } : {};
    return { ...t, ...st, ...(c ? { chords: c } : {}), ...(tb ? { timbre: tb } : {}) };
  };
  const refWithChords = reference ? withChords(reference) : null;

  useEffect(() => { if (reference) addHistory(reference); }, [reference?.id]);

  const [onlineGenres, setOnlineGenres] = useState<string[]>([]);
  useEffect(() => { dataSource.genres().then(setOnlineGenres, () => {}); }, []);

  const select = (t: Track) => {
    setNotFound(null);
    navigate({ search: { ref: t.id } });
  };
  // Surprise me: inspired by saved songs and recent searches; otherwise a currently popular song.
  const surprise = async () => {
    const known = [...saved, ...history];
    const exclude = Array.from(new Set([...known.map((t) => t.id), ...(reference ? [reference.id] : [])])).slice(0, 60);
    const artistIds = Array.from(new Set([...saved.map((t) => t.artistId), ...(reference ? [reference.artistId] : [])].filter(Boolean)));
    // recent searches store only the song id, so use their artists via the cached track lookup
    for (const h of history.slice(0, 3)) {
      const t = await dataSource.getTrack(h.id).catch(() => null);
      if (t?.artistId) artistIds.push(t.artistId);
    }
    if (artistIds.length) {
      const t = await dataSource.inspiredBy(Array.from(new Set(artistIds)).slice(0, 30), exclude).catch(() => null);
      if (t) return select(t);
    }
    const c = await dataSource.chart().catch(() => []);
    const pool = c.filter((t) => t.id !== reference?.id);
    const pick = pool[Math.floor(Math.random() * pool.length)];
    if (pick) select(pick);
  };

  const live = useMemo(
    () => (candidates && refWithChords ? applyFilters(recommend(refWithChords, candidates.map(withChords), weights), filters, refWithChords) : []),
    [candidates, reference, chordMap, timbreMap, weights, filters],
  );
  // Keep the list order steady while theme/chord scores arrive in the background.
  // The order only changes when the user changes something, or asks for the update.
  const [order, setOrder] = useState<string[] | null>(null);
  const liveRef = useRef(live);
  liveRef.current = live;
  useEffect(() => { setOrder(liveRef.current.map((r) => r.track.id)); }, [reference?.id, loaded, weights, filters]);
  const results = useMemo(() => {
    if (!order) return live;
    const pos = new Map(order.map((id, i) => [id, i]));
    return [...live].sort((a, b) => (pos.get(a.track.id) ?? 1e6) - (pos.get(b.track.id) ?? 1e6));
  }, [live, order]);
  const reordered = !!order && results.some((r, i) => live[i]?.track.id !== r.track.id);
  const applyRanking = () => setOrder(live.map((r) => r.track.id));
  useEffect(() => setShown(PAGE), [reference?.id, filters]);
  const artists = useMemo(() => Array.from(new Set((candidates ?? []).map((t) => t.artist))).sort(), [candidates]);
  // Same-artist songs get their own row; scored with the same math as everything else (no artist boost).
  const [moreOpen, setMoreOpen] = useState(false);
  const moreFromArtist = useMemo(
    () => (candidates && refWithChords ? recommend(refWithChords, candidates.filter((t) => t.artistId === refWithChords.artistId).map(withChords), weights).sort((a, b) => b.overall - a.overall) : []),
    [candidates, reference, chordMap, timbreMap, weights],
  );
  const genres = useMemo(
    () => Array.from(new Set([...(candidates ?? []).flatMap((t) => t.genres), ...onlineGenres, ...filters.genres])).sort(),
    [candidates, onlineGenres, filters.genres],
  );

  const refArtist = reference?.artist ?? "this artist";
  const chips = activeChips(filters, refArtist, setFilters);
  const resetAll = () => setFilters(DEFAULT_FILTERS);
  const panel = (
    <FiltersPanel filters={filters} setFilters={setFilters} weights={weights} setWeights={setWeights} referenceArtist={refArtist} artists={artists} genres={genres} onReset={resetAll} />
  );

  return (
    <main>
      <section className="bg-hero">
        <div className="mx-auto max-w-3xl px-4 pb-10 pt-14 text-center sm:pt-20">
          <h1 className="text-4xl font-extrabold leading-[1.05] tracking-tight sm:text-6xl">
            Songs that sound like <span className="text-primary">your song.</span>
          </h1>
          <p className="mx-auto mt-4 max-w-xl text-base text-muted-foreground sm:text-lg">{BRAND.tagline}</p>
          <div className="mt-8 text-left">
            <SearchBox onSelect={select} onNotFound={(q) => setNotFound(q)} onSurprise={() => void surprise()} />
            {history.length > 1 && (
              <nav aria-label="Recently matched" className="mt-3 flex flex-wrap items-center gap-1.5 text-xs">
                <span className="text-muted-foreground">Recent:</span>
                {history.filter((h) => h.id !== reference?.id).slice(0, 6).map((h) => (
                  <button key={h.id} type="button" onClick={() => navigate({ search: { ref: h.id } })} className="max-w-[14rem] truncate rounded-full border border-border px-2.5 py-1 hover:border-primary hover:text-primary">
                    {h.title} · {h.artist}
                  </button>
                ))}
                <button type="button" onClick={clearHistory} className="px-1 text-muted-foreground hover:text-foreground">Clear</button>
              </nav>
            )}
          </div>
        </div>
      </section>

      <div className="mx-auto max-w-7xl px-4 pb-20 sm:px-6">
        {notFound && (
          <div className="fade-up mb-6 rounded-2xl border border-border bg-card p-5" role="status">
            <div className="flex items-start gap-3">
              <SearchX className="mt-0.5 h-5 w-5 text-muted-foreground" />
              <div className="flex-1">
                <p className="font-semibold">We couldn't find “{notFound}”</p>
                <p className="text-sm text-muted-foreground">Check the spelling, or try just the song title or just the artist.</p>
              </div>
              <button type="button" aria-label="Dismiss" onClick={() => setNotFound(null)} className="text-muted-foreground hover:text-foreground"><X className="h-4 w-4" /></button>
            </div>
          </div>
        )}

        {refError ? (
          <Empty icon={<AlertTriangle className="h-6 w-6" />} title="We couldn't load that song" body="The music catalog didn't respond, or the song no longer exists.">
            <button type="button" onClick={() => setAttempt((a) => a + 1)} className="rounded-full bg-primary px-4 py-2 text-sm font-bold text-primary-foreground">Try again</button>
          </Empty>
        ) : !ref ? null : !reference ? (
          <div className="mb-8 flex gap-5 rounded-3xl border border-border bg-card p-6" aria-busy="true">
            <Skeleton className="h-32 w-32 rounded-2xl bg-muted" />
            <div className="flex-1 space-y-3 pt-2"><Skeleton className="h-3 w-24 bg-muted" /><Skeleton className="h-7 w-2/3 bg-muted" /><Skeleton className="h-4 w-1/3 bg-muted" /></div>
          </div>
        ) : (
        <>
        <section aria-label="Reference song" className="fade-up relative mb-8 overflow-hidden rounded-3xl border border-border bg-card p-5 sm:p-6" key={reference.id}>
          <div className="flex flex-col gap-5 sm:flex-row sm:items-center">
            <ArtPreviewButton track={reference} className="h-28 w-28 rounded-2xl shadow-2xl sm:h-32 sm:w-32" />
            <div className="min-w-0 flex-1">
              <p className="text-xs font-semibold uppercase tracking-[0.2em] text-primary">Matching against</p>
              <h2 className="mt-1 truncate text-2xl font-bold sm:text-3xl">{reference.title}</h2>
              <p className="text-muted-foreground">
                {reference.artist}{reference.album && ` · ${reference.album}`}{reference.year && ` · ${reference.year}`}
              </p>
              <div className="mt-3 flex flex-wrap gap-1.5 text-xs">
                {reference.genres.map((g) => <span key={g} className="rounded-full bg-accent px-2.5 py-0.5">{g}</span>)}
                {reference.bpm ? (
                  <span className="rounded-full border border-border px-2.5 py-0.5 text-muted-foreground">{Math.round(reference.bpm)} BPM</span>
                ) : null}
                <span className="rounded-full border border-border px-2.5 py-0.5 text-muted-foreground">{popularityTier(reference.popularity)}</span>
              </div>
              <p className="mt-2 text-xs text-muted-foreground">
                {reference.lyrics?.status === "found"
                  ? <>Lyrics: {reference.lyrics.themes.length ? reference.lyrics.themes.join(", ").toLowerCase() : "no clear theme"} · {moodLabel(reference.lyrics.valence)} mood</>
                  : reference.lyrics?.status === "instrumental" ? "Instrumental — no lyrics" : "Lyrics not found in the open lyrics database, so theme matching is off for this song."}
              </p>
              <div className="mt-1"><Instruments track={reference} compact /></div>
              <ChordLine info={chordMap[reference.id]} hasPreview={!!reference.previewUrl} />
            </div>
            <SaveButton track={reference} />
          </div>
          <details className="mt-4 rounded-xl px-3 text-xs">
            <summary className="cursor-pointer py-1 text-muted-foreground hover:text-foreground">Where does this come from?</summary>
            <div className="space-y-2 py-2">
              <p className="text-muted-foreground">Songs, covers, previews, broad genres, tempo and the "fans also play" artists come live from the Deezer music catalog. Themes and mood come from lyrics in LRCLIB (an open lyrics database), read by matching theme words — not by listening. Genre scores add MusicBrainz community style tags (unofficial, added by listeners) to Deezer's broad genre; sharing only a broad label like Pop is capped at 50%. Verified instrument credits come from MusicBrainz; when a recording has none, your browser scans its preview for a rough acoustic profile, labeled as an estimate and never used in scores. {CHORD_BASIS} Hooktheory isn't used: its public API can only list songs that use a given progression, not look up the chords of a searched song.</p>
              <div>
                <p className="font-semibold text-foreground">Known chord loops we label</p>
                <ul className="mt-1 space-y-0.5 text-muted-foreground">
                  {PATTERNS.map((p) => <li key={p.name}><span className="text-foreground">{p.name}</span> · {p.numerals.join("–")} · e.g. {p.example}</li>)}
                </ul>
              </div>
              <ConfidenceLegend />
            </div>
          </details>
        </section>

        <div className="grid gap-8 lg:grid-cols-[320px_1fr]">
          <aside className="hidden lg:block">
            <div className="sticky top-20 max-h-[calc(100vh-6rem)] overflow-y-auto rounded-2xl border border-border bg-card p-5">{panel}</div>
          </aside>

          <section aria-label="Similar songs">
            <div className="mb-3 flex flex-wrap items-center gap-2">
              <h2 className="mr-auto text-xl font-bold">
                Similar songs {candidates && <span className="text-muted-foreground">({results.length})</span>}
              </h2>
              <Sheet>
                <SheetTrigger asChild>
                  <button type="button" className="inline-flex items-center gap-2 rounded-full border border-border px-3.5 py-2 text-sm font-medium lg:hidden">
                    <SlidersHorizontal className="h-4 w-4" /> Filters{chips.length > 0 && ` (${chips.length})`}
                  </button>
                </SheetTrigger>
                <SheetContent side="left" className="w-[88vw] max-w-sm overflow-y-auto border-border bg-card">
                  <SheetTitle className="sr-only">Filters and priorities</SheetTitle>
                  <div className="pt-4">{panel}</div>
                </SheetContent>
              </Sheet>
              <label className="sr-only" htmlFor="sort">Sort by</label>
              <select
                id="sort"
                value={filters.sort}
                onChange={(e) => setFilters((f) => ({ ...f, sort: e.target.value as SortKey }))}
                className="rounded-full border border-border bg-card px-3.5 py-2 text-sm"
              >
                {SORTS.map((s) => <option key={s.v} value={s.v}>{s.label}</option>)}
              </select>
            </div>

            <p className="mb-3 text-xs text-muted-foreground">
              Ranked by your priorities: {DIMENSIONS.filter((d) => weights[d] > 0).sort((a, b) => weights[b] - weights[a]).slice(0, 3).map((d) => DIMENSION_LABELS[d]).join(", ") || "all categories equally"}
              {filters.preferUnderground && " · boosting lesser-known artists"}
            </p>
            {candidates && (lyricsDone < lyricsTotal || loadingExtra) && (
              <p className="mb-3 flex items-center gap-2 text-xs text-primary" role="status">
                <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-primary" />
                {loadingExtra ? "Adding songs from your chosen genres… " : ""}
                {lyricsDone < lyricsTotal && `Reading lyrics for theme matching… ${lyricsDone} of ${lyricsTotal}. `}
                The list stays in place while scores fill in.
              </p>
            )}
            {reordered && (
              <div className="fade-up mb-3 flex flex-wrap items-center gap-2 rounded-xl border border-primary/40 bg-primary/10 px-3 py-2 text-xs" role="status">
                <span className="mr-auto">New theme and chord scores are in — the best order has changed.</span>
                <button type="button" onClick={applyRanking} className="rounded-full bg-primary px-3 py-1 font-bold text-primary-foreground">Update ranking</button>
              </div>
            )}

            {chips.length > 0 && (
              <div className="mb-4 flex flex-wrap items-center gap-1.5" aria-label="Active filters">
                {chips.map((c) => (
                  <button key={c.label} type="button" onClick={c.remove} className="fade-up inline-flex items-center gap-1 rounded-full bg-primary/15 px-2.5 py-1 text-xs font-medium text-primary hover:bg-primary/25">
                    {c.label} <X className="h-3 w-3" aria-label="remove" />
                  </button>
                ))}
                <button type="button" onClick={resetAll} className="px-2 text-xs text-muted-foreground hover:text-foreground">Clear all</button>
              </div>
            )}

            {reference && moreFromArtist.length > 0 && (
              <div className="mb-4 rounded-2xl border border-border bg-card/60">
                <button
                  type="button"
                  aria-expanded={moreOpen}
                  onClick={() => setMoreOpen((o) => !o)}
                  className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left text-sm font-semibold"
                >
                  <span>More from {reference.artist} <span className="font-normal text-muted-foreground">({moreFromArtist.length})</span></span>
                  <span className="text-xs font-normal text-primary">{moreOpen ? "Hide" : "Show"}</span>
                </button>
                {moreOpen && (
                  <div className="fade-up border-t border-border px-3 pb-3 pt-3">
                    <p className="mb-3 px-1 text-xs text-muted-foreground">Scored the same way as every other song — being by the same artist adds no points.</p>
                    <ol className="space-y-3">
                      {moreFromArtist.map((r, i) => <ResultCard key={r.track.id} rec={r} rank={i + 1} open={openId === `more-${r.track.id}`} onToggle={() => setOpenId((o) => (o === `more-${r.track.id}` ? null : `more-${r.track.id}`))} />)}
                    </ol>
                  </div>
                )}
              </div>
            )}
            {error ? (
              <Empty icon={<AlertTriangle className="h-6 w-6" />} title="Recommendations didn't load" body="Something went wrong fetching matches.">
                <button type="button" onClick={() => setAttempt((a) => a + 1)} className="rounded-full bg-primary px-4 py-2 text-sm font-bold text-primary-foreground">Try again</button>
              </Empty>
            ) : !candidates ? (
              <ul className="space-y-3" aria-busy="true" aria-label="Loading recommendations">
                {Array.from({ length: 5 }).map((_, i) => (
                  <li key={i} className="flex gap-4 rounded-2xl border border-border bg-card p-4">
                    <Skeleton className="h-16 w-16 rounded-lg bg-muted" />
                    <div className="flex-1 space-y-2"><Skeleton className="h-4 w-1/2 bg-muted" /><Skeleton className="h-3 w-1/3 bg-muted" /><Skeleton className="h-3 w-3/4 bg-muted" /></div>
                  </li>
                ))}
              </ul>
            ) : results.length === 0 ? (
              <Empty icon={<SearchX className="h-6 w-6" />} title="No songs match these filters" body="Try widening the popularity or release range, or removing a genre.">
                <button type="button" onClick={resetAll} className="rounded-full bg-primary px-4 py-2 text-sm font-bold text-primary-foreground">Reset filters</button>
              </Empty>
            ) : (
              <ol className="space-y-3" aria-live="polite">
                {results.slice(0, shown).map((r, i) => <ResultCard key={r.track.id} rec={r} rank={i + 1} open={openId === r.track.id} onToggle={() => setOpenId((o) => (o === r.track.id ? null : r.track.id))} />)}
              </ol>
            )}
            {candidates && results.length > 0 && (
              <div className="mt-5 flex flex-col items-center gap-2">
                <p className="text-xs text-muted-foreground" aria-live="polite">Showing {Math.min(shown, results.length)} of {results.length} songs</p>
                {shown < results.length ? (
                  <button type="button" onClick={() => setShown((n) => n + PAGE)} className="rounded-full border border-primary/50 px-5 py-2 text-sm font-semibold text-primary hover:bg-primary/10">
                    Load {Math.min(PAGE, results.length - shown)} more
                  </button>
                ) : results.length > PAGE ? <p className="text-xs text-muted-foreground">That's every relevant match we found.</p> : null}
              </div>
            )}
          </section>
        </div>
        </>
        )}
      </div>
    </main>
  );
}

function ChordLine({ info, hasPreview }: { info?: ChordInfo | undefined; hasPreview: boolean }) {
  if (!hasPreview) return <p className="mt-1 text-xs text-muted-foreground">Chords: unknown — no preview to analyse.</p>;
  if (!info) return <p className="mt-1 text-xs text-muted-foreground">Chords: estimating from the preview…</p>;
  if (info.status !== "found") return <p className="mt-1 text-xs text-muted-foreground">Chords: couldn't be estimated clearly from the preview, so they're left out of matching.</p>;
  return (
    <p className="mt-1 text-xs text-muted-foreground">
      Chords (estimated from preview): <span className="font-medium text-foreground">{mainLoop(info.numerals).join("–")}</span> in {info.key}
      {" "}({mainLoop(info.chords).join(" ")}){info.pattern && <> · <span className="text-primary">{info.pattern}</span></>}
    </p>
  );
}

function Empty({ icon, title, body, children }: { icon: React.ReactNode; title: string; body: string; children?: React.ReactNode }) {
  return (
    <div className="fade-up grid place-items-center rounded-2xl border border-dashed border-border px-6 py-14 text-center">
      <div className="mb-3 grid h-12 w-12 place-items-center rounded-full bg-secondary text-muted-foreground">{icon}</div>
      <p className="font-semibold">{title}</p>
      <p className="mt-1 max-w-sm text-sm text-muted-foreground">{body}</p>
      {children && <div className="mt-4">{children}</div>}
    </div>
  );
}

function activeChips(f: Filters, refArtist: string, set: (fn: (f: Filters) => Filters) => void) {
  const out: { label: string; remove: () => void }[] = [];
  if (f.artistMode === "exclude-ref") out.push({ label: `Excluding ${refArtist}`, remove: () => set((p) => ({ ...p, artistMode: "any" })) });
  if (f.artistMode === "choose")
    f.artists.forEach((a) => out.push({ label: a, remove: () => set((p) => ({ ...p, artists: p.artists.filter((x) => x !== a) })) }));
  if (f.popularity[0] > 0 || f.popularity[1] < 100)
    out.push({ label: `Popularity ${f.popularity[0]}–${f.popularity[1]}`, remove: () => set((p) => ({ ...p, popularity: [0, 100] })) });
  if (f.preferUnderground) out.push({ label: "Lesser-known first", remove: () => set((p) => ({ ...p, preferUnderground: false })) });
  f.genres.forEach((g) => out.push({ label: g, remove: () => set((p) => ({ ...p, genres: p.genres.filter((x) => x !== g) })) }));
  if (f.years[0] !== YEAR_BOUNDS[0] || f.years[1] !== YEAR_BOUNDS[1])
    out.push({ label: `${f.years[0]}–${f.years[1]}`, remove: () => set((p) => ({ ...p, years: [...YEAR_BOUNDS] })) });
  return out;
}
