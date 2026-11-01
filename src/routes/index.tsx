import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useMemo, useRef, useState } from "react";
import { AlertTriangle, SearchX, SlidersHorizontal, X } from "lucide-react";
import { Sheet, SheetContent, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { ArtPreviewButton } from "@/components/songmatch/ArtPreviewButton";
import { ConfidenceBadge, ConfidenceLegend } from "@/components/songmatch/ConfidenceBadge";
import { FiltersPanel } from "@/components/songmatch/FiltersPanel";
import { useIsMobile } from "@/hooks/use-mobile";
import { Instruments, ResultCard, SaveButton } from "@/components/songmatch/ResultCard";
import { SearchBox } from "@/components/songmatch/SearchBox";
import { BRAND } from "@/lib/songmatch/brand";
import { dataSource, type SongAnalysis } from "@/lib/songmatch/data-source";
import {
  type Check,
  type PipelineState,
  fullyAnalysed,
  pipelineProgress,
  withRetries,
} from "@/lib/songmatch/analysis-status";
import { applyFilters, popularityTier, recommend } from "@/lib/songmatch/similarity";
import { displayGenres } from "@/lib/songmatch/genre-profile";
import {
  DEFAULT_FILTERS,
  addHistory,
  clearHistory,
  useFilters,
  useHistory,
  useSaved,
  useWeights,
} from "@/lib/songmatch/store";
import { type ChordInfo } from "@/lib/songmatch/chords";
import type { TimbreInfo } from "@/lib/songmatch/timbre";
import { moodLabel } from "@/lib/songmatch/lyric-themes";
import {
  DIMENSIONS,
  DIMENSION_LABELS,
  type Filters,
  type SortKey,
  type StyleTags,
  type Track,
  YEAR_BOUNDS,
} from "@/lib/songmatch/types";

export const Route = createFileRoute("/")({
  validateSearch: (s: Record<string, unknown>): { ref?: string } =>
    typeof s["ref"] === "string" || typeof s["ref"] === "number" ? { ref: String(s["ref"]) } : {},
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
  const [enriched, setEnriched] = useState<Set<string>>(() => new Set());
  const [gaveUp, setGaveUp] = useState<Set<string>>(() => new Set());
  const [timedOut, setTimedOut] = useState(false);
  const [loadingExtra, setLoadingExtra] = useState(false);
  const [history] = useHistory();
  const [saved] = useSaved();
  const giveUp = (ids: string[], check: Check) =>
    ids.length &&
    setGaveUp((s) => {
      const n = new Set(s);
      ids.forEach((id) => n.add(`${id}:${check}`));
      return n;
    });

  // Load the reference song from the address; new visitors start with just the search bar.
  useEffect(() => {
    let live = true;
    setRefError(false);
    setGaveUp(new Set());
    if (!ref) {
      setReference(null);
      setCandidates(null);
      return;
    }
    const p = dataSource.getTrack(ref);
    p.then(
      (t) => {
        if (!live) return;
        if (t) setReference(t);
        else setRefError(true);
      },
      () => live && setRefError(true),
    );
    return () => {
      live = false;
    };
  }, [ref, attempt]);

  // The reference's lyric reading drives theme matching and the theme playlists, so finish it before looking for candidates.
  const refLyricsSettled = !!reference && (!!reference.lyrics || gaveUp.has(`${reference.id}:lyrics`));
  useEffect(() => {
    if (!reference || reference.lyrics) return;
    let live = true;
    void withRetries(
      [reference],
      async ([t]) => {
        const got = await dataSource.lyrics([t!]);
        const l = got[t!.id];
        if (!l) return [t!];
        if (live) setReference((r) => (r && r.id === t!.id ? { ...r, lyrics: l } : r));
        return [];
      },
      { live: () => live },
    ).then(
      (left) =>
        live &&
        giveUp(
          left.map((t) => t.id),
          "lyrics",
        ),
    );
    return () => {
      live = false;
    };
  }, [reference?.id, attempt]);

  // Song details and lyrics are fetched in parallel batches; anything that fails is retried before giving up.
  const processTracks = (ts: Track[], live: () => boolean) => {
    const batches = chunk(ts, 5);
    void runPool(batches, 4, async (b) => {
      const left = await withRetries(
        b,
        async (items) => {
          const got = await dataSource.enrich(items);
          if (!live()) return [];
          const byId = new Map(got.map((t) => [t.id, t]));
          setCandidates(
            (prev) =>
              prev &&
              prev.map((t) => {
                const e = byId.get(t.id);
                return e ? { ...e, lyrics: t.lyrics ?? e.lyrics } : t;
              }),
          );
          setEnriched((s) => {
            const n = new Set(s);
            got.forEach((t) => n.add(t.id));
            return n;
          });
          return items.filter((t) => !byId.has(t.id));
        },
        { live },
      );
      if (live())
        giveUp(
          left.map((t) => t.id),
          "details",
        );
    });
    void runPool(batches, 6, async (b) => {
      const left = await withRetries(
        b.filter((t) => !t.lyrics),
        async (items) => {
          const got = await dataSource.lyrics(items);
          if (!live()) return [];
          setCandidates((prev) => prev && prev.map((t) => (got[t.id] && !t.lyrics ? { ...t, lyrics: got[t.id] } : t)));
          return items.filter((t) => !got[t.id]);
        },
        { live },
      );
      if (live())
        giveUp(
          left.map((t) => t.id),
          "lyrics",
        );
    });
  };

  // Chords and sound texture come from preview scans; style tags from listener tags. Saved analysis is reused first.
  const [chordMap, setChordMap] = useState<Record<string, ChordInfo>>({});
  const [timbreMap, setTimbreMap] = useState<Record<string, TimbreInfo>>({});
  const [styleMap, setStyleMap] = useState<Record<string, StyleTags | null>>({});
  const scanned = useRef(new Set<string>());
  const styleAsked = useRef(new Set<string>());

  /** Pulls in analysis any visitor already finished, so only new work is done. */
  const applySaved = async (ts: Track[]): Promise<Track[]> => {
    const saved = await dataSource.analysis(ts.map((t) => t.id)).catch(() => ({}) as Record<string, SongAnalysis>);
    const chords: Record<string, ChordInfo> = {},
      timbre: Record<string, TimbreInfo> = {},
      style: Record<string, StyleTags | null> = {};
    for (const [id, a] of Object.entries(saved)) {
      if (a.chords && a.timbre) {
        chords[id] = a.chords;
        timbre[id] = a.timbre;
        scanned.current.add(id);
      }
      if ("style" in a) {
        style[id] = a.style ?? null;
        styleAsked.current.add(id);
      }
    }
    setChordMap((m) => ({ ...chords, ...m }));
    setTimbreMap((m) => ({ ...timbre, ...m }));
    setStyleMap((m) => ({ ...style, ...m }));
    return ts.map((t) => (!t.lyrics && saved[t.id]?.lyrics ? { ...t, lyrics: saved[t.id]!.lyrics } : t));
  };

  useEffect(() => {
    if (!reference || !refLyricsSettled) return;
    let live = true;
    setCandidates(null);
    setError(false);
    setEnriched(new Set());
    void applySaved([reference]);
    dataSource.getCandidates(reference).then(
      async (c) => {
        const withSaved = await applySaved(c);
        if (!live) return;
        setCandidates(withSaved);
        processTracks(withSaved, () => live);
      },
      () => live && setError(true),
    );
    return () => {
      live = false;
    };
  }, [reference?.id, refLyricsSettled, attempt]);

  // Picking a genre also pulls in more same-theme songs from that genre — merged in place, no reload.
  const extraGenres = filters.genres
    .filter((g) => !reference?.genres.includes(g))
    .slice(0, 3)
    .sort();
  const extraKey = extraGenres.join("|");
  const loaded = candidates !== null;
  useEffect(() => {
    if (!reference || !loaded || !extraKey) return;
    let live = true;
    setLoadingExtra(true);
    dataSource.getCandidates(reference, extraGenres).then(
      async (c) => {
        const fresh = await applySaved(c);
        if (!live) return;
        let added: Track[] = [];
        setCandidates((prev) => {
          if (!prev) return prev;
          const have = new Set(prev.map((t) => t.id));
          added = fresh.filter((t) => !have.has(t.id));
          return [...prev, ...added];
        });
        setLoadingExtra(false);
        queueMicrotask(() => processTracks(added, () => live));
      },
      () => live && setLoadingExtra(false),
    );
    return () => {
      live = false;
    };
  }, [reference?.id, extraKey, loaded]);

  // Preview scans (one shared download per song) once a song's details are in; finished scans are shared for reuse.
  useEffect(() => {
    if (!reference) return;
    const ts = [reference, ...(candidates ?? []).filter((t) => enriched.has(t.id))].filter(
      (t) => !scanned.current.has(t.id),
    );
    if (!ts.length) return;
    ts.forEach((t) => scanned.current.add(t.id));
    void Promise.all([import("@/lib/songmatch/chord-analyzer"), import("@/lib/songmatch/timbre-analyzer")]).then(
      ([{ analyseChords }, { scanTimbre }]) => {
        ts.forEach((t) => {
          const c = analyseChords(t.id, t.previewUrl).then((info) => {
            setChordMap((m) => (m[t.id] ? m : { ...m, [t.id]: info }));
            return info;
          });
          const s = scanTimbre(t.id, t.previewUrl).then((info) => {
            setTimbreMap((m) => (m[t.id] ? m : { ...m, [t.id]: info }));
            return info;
          });
          void Promise.all([c, s]).then(([ci, si]) => dataSource.shareScan(t.id, ci, si));
        });
      },
    );
  }, [reference?.id, enriched.size]);

  // Style tags ~20+ songs at a time (the server batches further); failed lookups are asked again a couple of times.
  const askStyle = (part: Track[], round = 0) => {
    dataSource.styleTags(part).then(
      (got) => {
        setStyleMap((m) => ({ ...got, ...m }));
        const left = part.filter((t) => !(t.id in got));
        if (!left.length) return;
        if (round >= 2)
          return giveUp(
            left.map((t) => t.id),
            "style",
          );
        setTimeout(() => askStyle(left, round + 1), 3000 * (round + 1));
      },
      () =>
        round >= 2
          ? giveUp(
              part.map((t) => t.id),
              "style",
            )
          : setTimeout(() => askStyle(part, round + 1), 3000 * (round + 1)),
    );
  };
  useEffect(() => {
    if (!reference) return;
    const ready = [reference, ...(candidates ?? []).filter((t) => enriched.has(t.id))];
    const todo = ready.filter((t) => t.isrc && !(t.id in styleMap) && !styleAsked.current.has(t.id));
    const allIn = !!candidates && candidates.every((t) => enriched.has(t.id) || gaveUp.has(`${t.id}:details`));
    if (!todo.length || (!todo.some((t) => t.id === reference.id) && todo.length < 20 && !allIn)) return;
    todo.forEach((t) => styleAsked.current.add(t.id));
    chunk(todo, 100).forEach((part) => askStyle(part));
  }, [reference?.id, enriched.size, candidates?.length, gaveUp.size]);

  const withChords = (t: Track): Track => {
    const c = chordMap[t.id],
      tb = timbreMap[t.id];
    const st = t.id in styleMap ? { style: styleMap[t.id] } : {};
    return { ...t, ...st, ...(c ? { chords: c } : {}), ...(tb ? { timbre: tb } : {}) };
  };
  const refWithChords = reference ? withChords(reference) : null;

  // Results stay hidden until every song is fully checked, so the ranking never shifts after it appears.
  const pipe: PipelineState = { enriched, styleMap, chordMap, timbreMap, gaveUp };
  const progress = useMemo(
    () =>
      reference && candidates
        ? pipelineProgress(reference, candidates, pipe)
        : {
            pct: 4,
            stage: refLyricsSettled ? "Finding similar songs" : "Reading lyrics for theme",
            settled: false,
            analysed: 0,
          },
    [reference, candidates, enriched, styleMap, chordMap, timbreMap, gaveUp, refLyricsSettled],
  );
  // Safety net: never leave people waiting forever if one lookup stalls.
  useEffect(() => {
    setTimedOut(false);
    if (!candidates) return;
    const id = setTimeout(() => setTimedOut(true), 90000);
    return () => clearTimeout(id);
  }, [reference?.id, candidates?.length]);
  const ready = !!candidates && !loadingExtra && (progress.settled || timedOut);
  // Only songs that finished every check are ranked; a song still missing checks is never ranked as if it were complete.
  const rankable = useMemo(
    () => (ready && candidates ? candidates.filter((t) => fullyAnalysed(t, pipe)).map(withChords) : []),
    [ready, candidates, chordMap, timbreMap, styleMap, enriched, gaveUp],
  );

  useEffect(() => {
    if (reference) addHistory(reference);
  }, [reference?.id]);

  const [onlineGenres, setOnlineGenres] = useState<string[]>([]);
  useEffect(() => {
    dataSource.genres().then(setOnlineGenres, () => {});
  }, []);

  const select = (t: Track) => {
    setNotFound(null);
    navigate({ search: { ref: t.id } });
  };
  // Surprise me: inspired by saved songs and recent searches; otherwise a currently popular song.
  const surprise = async () => {
    const known = [...saved, ...history];
    const exclude = Array.from(new Set([...known.map((t) => t.id), ...(reference ? [reference.id] : [])])).slice(0, 60);
    const artistIds = Array.from(
      new Set([...saved.map((t) => t.artistId), ...(reference ? [reference.artistId] : [])].filter(Boolean)),
    );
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

  // Scoring runs once everything is in (not on every partial update), which also keeps the page responsive while loading.
  const results = useMemo(
    () =>
      ready && refWithChords ? applyFilters(recommend(refWithChords, rankable, weights), filters, refWithChords) : [],
    [ready, rankable, reference, weights, filters],
  );
  useEffect(() => setShown(PAGE), [reference?.id, filters]);
  const artists = useMemo(() => Array.from(new Set((candidates ?? []).map((t) => t.artist))).sort(), [candidates]);
  // Same-artist songs get their own row; scored with the same math as everything else (no artist boost).
  const [moreOpen, setMoreOpen] = useState(false);
  const moreFromArtist = useMemo(
    () =>
      ready && refWithChords
        ? recommend(
            refWithChords,
            rankable.filter((t) => t.artistId === refWithChords.artistId),
            weights,
          ).sort((a, b) => b.overall - a.overall)
        : [],
    [ready, rankable, reference, weights],
  );
  const genres = useMemo(
    () =>
      Array.from(
        new Set([
          ...(candidates ?? []).flatMap((t) => displayGenres(withChords(t))),
          ...onlineGenres,
          ...filters.genres,
        ]),
      ).sort(),
    [candidates, onlineGenres, filters.genres, styleMap],
  );

  const isMobile = useIsMobile();
  const refArtist = reference?.artist ?? "this artist";
  const chips = activeChips(filters, refArtist, setFilters);
  const resetAll = () => setFilters(DEFAULT_FILTERS);
  const panel = (
    <FiltersPanel
      filters={filters}
      setFilters={setFilters}
      weights={weights}
      setWeights={setWeights}
      referenceArtist={refArtist}
      artists={artists}
      genres={genres}
      onReset={resetAll}
    />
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
                {history
                  .filter((h) => h.id !== reference?.id)
                  .slice(0, 6)
                  .map((h) => (
                    <button
                      key={h.id}
                      type="button"
                      onClick={() => navigate({ search: { ref: h.id } })}
                      className="max-w-[14rem] truncate rounded-full border border-border px-2.5 py-1 hover:border-primary hover:text-primary"
                    >
                      {h.title} · {h.artist}
                    </button>
                  ))}
                <button
                  type="button"
                  onClick={clearHistory}
                  className="px-1 text-muted-foreground hover:text-foreground"
                >
                  Clear
                </button>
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
                <p className="text-sm text-muted-foreground">
                  Check the spelling, or try just the song title or just the artist.
                </p>
              </div>
              <button
                type="button"
                aria-label="Dismiss"
                onClick={() => setNotFound(null)}
                className="text-muted-foreground hover:text-foreground"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>
        )}

        {refError ? (
          <Empty
            icon={<AlertTriangle className="h-6 w-6" />}
            title="We couldn't load that song"
            body="The music catalog didn't respond, or the song no longer exists."
          >
            <button
              type="button"
              onClick={() => setAttempt((a) => a + 1)}
              className="rounded-full bg-primary px-4 py-2 text-sm font-bold text-primary-foreground"
            >
              Try again
            </button>
          </Empty>
        ) : !ref ? null : !reference ? (
          <div className="mb-8 flex gap-5 rounded-3xl border border-border bg-card p-6" aria-busy="true">
            <Skeleton className="h-32 w-32 rounded-2xl bg-muted" />
            <div className="flex-1 space-y-3 pt-2">
              <Skeleton className="h-3 w-24 bg-muted" />
              <Skeleton className="h-7 w-2/3 bg-muted" />
              <Skeleton className="h-4 w-1/3 bg-muted" />
            </div>
          </div>
        ) : (
          <>
            <section
              aria-label="Reference song"
              className="fade-up relative mb-8 overflow-hidden rounded-3xl border border-border bg-card p-5 sm:p-6"
              key={reference.id}
            >
              <div className="flex flex-col gap-5 sm:flex-row sm:items-center">
                <ArtPreviewButton track={reference} className="h-28 w-28 rounded-2xl shadow-2xl sm:h-32 sm:w-32" />
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-semibold uppercase tracking-[0.2em] text-primary">Matching against</p>
                  <h2 className="mt-1 truncate text-2xl font-bold sm:text-3xl">{reference.title}</h2>
                  <p className="text-muted-foreground">
                    {reference.artist}
                    {reference.album && ` · ${reference.album}`}
                    {reference.year && ` · ${reference.year}`}
                  </p>
                  <div className="mt-3 flex flex-wrap gap-1.5 text-xs">
                    {displayGenres(refWithChords ?? reference).map((g) => (
                      <span key={g} className="rounded-full bg-accent px-2.5 py-0.5">
                        {g}
                      </span>
                    ))}
                    {reference.bpm ? (
                      <span className="rounded-full border border-border px-2.5 py-0.5 text-muted-foreground">
                        {Math.round(reference.bpm)} BPM
                      </span>
                    ) : null}
                    <span className="rounded-full border border-border px-2.5 py-0.5 text-muted-foreground">
                      {popularityTier(reference.popularity)}
                    </span>
                  </div>
                  {reference.lyrics?.status === "found" ? (
                    <p className="mt-2 text-xs text-muted-foreground">
                      {reference.lyrics.about
                        ? `${reference.lyrics.about.replace(/\.?$/, "")} · `
                        : reference.lyrics.themes.length
                          ? `About ${reference.lyrics.themes.slice(0, 3).join(", ").toLowerCase()} · `
                          : ""}
                      {moodLabel(reference.lyrics.valence)} mood
                    </p>
                  ) : reference.lyrics?.status === "instrumental" ? (
                    <p className="mt-2 text-xs text-muted-foreground">Instrumental</p>
                  ) : null}
                  <div className="mt-1">
                    <Instruments track={reference} compact />
                  </div>
                </div>
                <SaveButton track={reference} />
              </div>
            </section>

            <div>
              <section aria-label="Similar songs">
                <div className="mb-3 flex flex-wrap items-center gap-2">
                  <h2 className="mr-auto text-xl font-bold">
                    Similar songs {ready && <span className="text-muted-foreground">({results.length})</span>}
                  </h2>
                  <label className="sr-only" htmlFor="sort">
                    Sort by
                  </label>
                  <select
                    id="sort"
                    value={filters.sort}
                    onChange={(e) => setFilters((f) => ({ ...f, sort: e.target.value as SortKey }))}
                    className="min-h-11 rounded-full border border-border bg-card px-3.5 py-2 text-sm"
                  >
                    {SORTS.map((s) => (
                      <option key={s.v} value={s.v}>
                        {s.label}
                      </option>
                    ))}
                  </select>
                  <Sheet>
                    <SheetTrigger asChild>
                      <button
                        type="button"
                        aria-label="Open filters and priorities"
                        className="inline-flex min-h-11 items-center gap-2 rounded-full border border-border bg-card px-4 py-2 text-sm font-medium hover:border-primary hover:text-primary"
                      >
                        <SlidersHorizontal className="h-4 w-4" /> Filters
                        {chips.length > 0 && (
                          <span className="rounded-full bg-primary px-1.5 text-xs font-bold text-primary-foreground">
                            {chips.length}
                          </span>
                        )}
                      </button>
                    </SheetTrigger>
                    <SheetContent
                      side={isMobile ? "bottom" : "right"}
                      className={`overflow-y-auto border-border bg-card ${isMobile ? "max-h-[88dvh] rounded-t-3xl pb-[max(1.5rem,env(safe-area-inset-bottom))]" : "w-full sm:max-w-md"}`}
                    >
                      <SheetTitle className="sr-only">Filters and priorities</SheetTitle>
                      {isMobile && <div className="mx-auto mb-2 h-1.5 w-12 rounded-full bg-muted" aria-hidden />}
                      <div className="pt-4">{panel}</div>
                    </SheetContent>
                  </Sheet>
                </div>

                <p className="mb-3 text-xs text-muted-foreground">
                  Ranked by your priorities:{" "}
                  {DIMENSIONS.filter((d) => weights[d] > 0)
                    .sort((a, b) => weights[b] - weights[a])
                    .slice(0, 3)
                    .map((d) => DIMENSION_LABELS[d])
                    .join(", ") || "all categories equally"}
                  {filters.preferUnderground && " · boosting lesser-known artists"}
                </p>

                {chips.length > 0 && (
                  <div className="mb-4 flex flex-wrap items-center gap-1.5" aria-label="Active filters">
                    {chips.map((c) => (
                      <button
                        key={c.label}
                        type="button"
                        onClick={c.remove}
                        className="fade-up inline-flex items-center gap-1 rounded-full bg-primary/15 px-2.5 py-1 text-xs font-medium text-primary hover:bg-primary/25"
                      >
                        {c.label} <X className="h-3 w-3" aria-label="remove" />
                      </button>
                    ))}
                    <button
                      type="button"
                      onClick={resetAll}
                      className="px-2 text-xs text-muted-foreground hover:text-foreground"
                    >
                      Clear all
                    </button>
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
                      <span>
                        More from {reference.artist}{" "}
                        <span className="font-normal text-muted-foreground">({moreFromArtist.length})</span>
                      </span>
                      <span className="text-xs font-normal text-primary">{moreOpen ? "Hide" : "Show"}</span>
                    </button>
                    {moreOpen && (
                      <div className="fade-up border-t border-border px-3 pb-3 pt-3">
                        <p className="mb-3 px-1 text-xs text-muted-foreground">
                          Scored the same way as every other song — being by the same artist adds no points.
                        </p>
                        <ol className="space-y-3">
                          {moreFromArtist.map((r, i) => (
                            <ResultCard
                              key={r.track.id}
                              rec={r}
                              rank={i + 1}
                              open={openId === `more-${r.track.id}`}
                              onToggle={() =>
                                setOpenId((o) => (o === `more-${r.track.id}` ? null : `more-${r.track.id}`))
                              }
                            />
                          ))}
                        </ol>
                      </div>
                    )}
                  </div>
                )}
                {error ? (
                  <Empty
                    icon={<AlertTriangle className="h-6 w-6" />}
                    title="Recommendations didn't load"
                    body="Something went wrong fetching matches."
                  >
                    <button
                      type="button"
                      onClick={() => setAttempt((a) => a + 1)}
                      className="rounded-full bg-primary px-4 py-2 text-sm font-bold text-primary-foreground"
                    >
                      Try again
                    </button>
                  </Empty>
                ) : !ready ? (
                  <LoadingBar
                    pct={progress.pct}
                    stage={loadingExtra ? "Adding songs from your chosen genres" : progress.stage}
                  />
                ) : results.length === 0 ? (
                  <Empty
                    icon={<SearchX className="h-6 w-6" />}
                    title="No songs match these filters"
                    body="Try widening the popularity or release range, or removing a genre."
                  >
                    <button
                      type="button"
                      onClick={resetAll}
                      className="rounded-full bg-primary px-4 py-2 text-sm font-bold text-primary-foreground"
                    >
                      Reset filters
                    </button>
                  </Empty>
                ) : (
                  <ol className="space-y-3" aria-live="polite">
                    {results.slice(0, shown).map((r, i) => (
                      <ResultCard
                        key={r.track.id}
                        rec={r}
                        rank={i + 1}
                        open={openId === r.track.id}
                        onToggle={() => setOpenId((o) => (o === r.track.id ? null : r.track.id))}
                      />
                    ))}
                  </ol>
                )}
                {ready && results.length > 0 && (
                  <div className="mt-5 flex flex-col items-center gap-2">
                    <p className="text-xs text-muted-foreground" aria-live="polite">
                      Showing {Math.min(shown, results.length)} of {results.length} songs
                    </p>
                    {shown < results.length ? (
                      <button
                        type="button"
                        onClick={() => setShown((n) => n + PAGE)}
                        className="rounded-full border border-primary/50 px-5 py-2 text-sm font-semibold text-primary hover:bg-primary/10"
                      >
                        Load {Math.min(PAGE, results.length - shown)} more
                      </button>
                    ) : results.length > PAGE ? (
                      <p className="text-xs text-muted-foreground">That's every relevant match we found.</p>
                    ) : null}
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

function Empty({
  icon,
  title,
  body,
  children,
}: {
  icon: React.ReactNode;
  title: string;
  body: string;
  children?: React.ReactNode;
}) {
  return (
    <div className="fade-up grid place-items-center rounded-2xl border border-dashed border-border px-6 py-14 text-center">
      <div className="mb-3 grid h-12 w-12 place-items-center rounded-full bg-secondary text-muted-foreground">
        {icon}
      </div>
      <p className="font-semibold">{title}</p>
      <p className="mt-1 max-w-sm text-sm text-muted-foreground">{body}</p>
      {children && <div className="mt-4">{children}</div>}
    </div>
  );
}

function activeChips(f: Filters, refArtist: string, set: (fn: (f: Filters) => Filters) => void) {
  const out: { label: string; remove: () => void }[] = [];
  if (f.artistMode === "exclude-ref")
    out.push({ label: `Excluding ${refArtist}`, remove: () => set((p) => ({ ...p, artistMode: "any" })) });
  if (f.artistMode === "choose")
    f.artists.forEach((a) =>
      out.push({ label: a, remove: () => set((p) => ({ ...p, artists: p.artists.filter((x) => x !== a) })) }),
    );
  if (f.popularity[0] > 0 || f.popularity[1] < 100)
    out.push({
      label: `Popularity ${f.popularity[0]}–${f.popularity[1]}`,
      remove: () => set((p) => ({ ...p, popularity: [0, 100] })),
    });
  if (f.preferUnderground)
    out.push({ label: "Lesser-known first", remove: () => set((p) => ({ ...p, preferUnderground: false })) });
  f.genres.forEach((g) =>
    out.push({ label: g, remove: () => set((p) => ({ ...p, genres: p.genres.filter((x) => x !== g) })) }),
  );
  if (f.years[0] !== YEAR_BOUNDS[0] || f.years[1] !== YEAR_BOUNDS[1])
    out.push({ label: `${f.years[0]}–${f.years[1]}`, remove: () => set((p) => ({ ...p, years: [...YEAR_BOUNDS] })) });
  return out;
}

function LoadingBar({ pct, stage }: { pct: number; stage: string }) {
  return (
    <div className="fade-up space-y-3" aria-busy="true">
      <div
        className="rounded-2xl border border-border bg-card p-5"
        role="progressbar"
        aria-label="Finding your matches"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={pct}
        aria-valuetext={`${stage}, ${pct}%`}
      >
        <div className="mb-2.5 flex items-center justify-between gap-3 text-sm">
          <span className="font-medium">{stage}…</span>
          <span className="font-display font-bold tabular-nums text-primary">{pct}%</span>
        </div>
        <div className="h-2 overflow-hidden rounded-full bg-muted">
          <div
            className="h-full rounded-full bg-primary transition-[width] duration-500 ease-out"
            style={{ width: `${pct}%` }}
          />
        </div>
      </div>
      <ul className="space-y-3 opacity-50" aria-hidden>
        {Array.from({ length: 3 }).map((_, i) => (
          <li key={i} className="flex gap-4 rounded-2xl border border-border bg-card p-4">
            <Skeleton className="h-16 w-16 rounded-lg bg-muted" />
            <div className="flex-1 space-y-2">
              <Skeleton className="h-4 w-1/2 bg-muted" />
              <Skeleton className="h-3 w-1/3 bg-muted" />
              <Skeleton className="h-3 w-3/4 bg-muted" />
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}

function chunk<T>(xs: T[], n: number): T[][] {
  return Array.from({ length: Math.ceil(xs.length / n) }, (_, i) => xs.slice(i * n, i * n + n));
}

async function runPool<T>(items: T[], n: number, fn: (t: T) => Promise<void>): Promise<void> {
  let i = 0;
  await Promise.all(
    Array.from({ length: Math.min(n, items.length) }, async () => {
      while (i < items.length) await fn(items[i++]!);
    }),
  );
}
