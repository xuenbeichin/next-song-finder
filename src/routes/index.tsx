import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { AlertTriangle, RefreshCw, SearchX, SlidersHorizontal, X } from "lucide-react";
import { toast } from "sonner";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Sheet, SheetContent, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { ArtPreviewButton } from "@/components/songmatch/ArtPreviewButton";
import { ConfidenceBadge, ConfidenceLegend } from "@/components/songmatch/ConfidenceBadge";
import { FiltersPanel } from "@/components/songmatch/FiltersPanel";
import { useIsMobile } from "@/hooks/use-mobile";
import { Instruments, ResultCard, SaveButton } from "@/components/songmatch/ResultCard";
import { SearchBox } from "@/components/songmatch/SearchBox";
import { BRAND } from "@/lib/songmatch/brand";
import { dataSource } from "@/lib/songmatch/data-source";
import { useMutation, useQuery, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { discoveryQuery } from "@/lib/songmatch/discovery-query";
import { SCORING_VERSION, expandedDiscovery, expansionGenres } from "@/lib/songmatch/discovery";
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
import { moodLabel } from "@/lib/songmatch/lyric-themes";
import {
  DIMENSIONS,
  DIMENSION_LABELS,
  type Filters,
  type SortKey,
  type Track,
  YEAR_BOUNDS,
} from "@/lib/songmatch/types";

export const Route = createFileRoute("/")({
  validateSearch: (s: Record<string, unknown>): { ref?: string; revision?: string; after?: string } => ({
    ...(typeof s["ref"] === "string" || typeof s["ref"] === "number" ? { ref: String(s["ref"]) } : {}),
    ...(typeof s["revision"] === "string" && /^[0-9a-f-]{36}$/i.test(s["revision"]) ? { revision: s["revision"] } : {}),
    ...(typeof s["after"] === "string" && /^[0-9a-f-]{36}$/i.test(s["after"]) ? { after: s["after"] } : {}),
  }),
  loaderDeps: ({ search }) => ({ ref: search.ref, revision: search.revision, after: search.after }),
  loader: ({ context, deps }) => context.queryClient.ensureQueryData(discoveryQuery(deps.ref, [], deps.revision, deps.after)),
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
  const { ref, revision, after } = Route.useSearch();
  const navigate = useNavigate({ from: "/" });
  const [reference, setReference] = useState<Track | null>(null);
  const [refError, setRefError] = useState(false);
  const [filters, setFilters] = useFilters();
  const [weights, setWeights] = useWeights();
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [draftFilters, setDraftFilters] = useState(filters);
  const [draftWeights, setDraftWeights] = useState(weights);
  const [error, setError] = useState(false);
  const [notFound, setNotFound] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [openId, setOpenId] = useState<string | null>(null);
  const [shown, setShown] = useState(PAGE);
  const [history] = useHistory();
  const [saved] = useSaved();
  const client = useQueryClient();
  // Only the loader's query may suspend: genre filters come from this device's saved settings after hydration,
  // and suspending on that different key mid-hydration blanks the page.
  const base = useSuspenseQuery(discoveryQuery(ref, [], revision, after));
  const extraGenres = expansionGenres(filters.genres, base.data.snapshot?.reference ?? reference);
  const extraKey = extraGenres.join("|");
  const query = discoveryQuery(ref, extraGenres);
  const extra = useQuery({ ...query, enabled: !!extraKey });
  const shared = { data: expandedDiscovery(base.data, extraKey ? extra.data : undefined) };
  const snapshot = shared.data.snapshot;
  const ready = !!snapshot && snapshot.scoringVersion === SCORING_VERSION;
  const candidates = snapshot?.candidates ?? null;
  const rankable = candidates ?? [];
  const refWithChords = snapshot?.reference ?? reference;
  const withChords = (track: Track) => track;
  const progress = { pct: shared.data.pct, stage: "Finding your matches" };

  useEffect(() => {
    let live = true;
    setRefError(false);
    setReference(snapshot?.reference ?? null);
    if (!ref || snapshot) return;
    dataSource.getTrack(ref).then((track) => {
      if (!live) return;
      if (track) setReference(track); else setRefError(true);
    }, () => live && setRefError(true));
    return () => { live = false; };
  }, [ref, snapshot?.revision, attempt]);

  useEffect(() => {
    if (!ref || revision) return;
    let live = true;
    setError(false);
    dataSource.startDiscovery(ref, []).then((response) => {
      if (live && !after && !base.data.snapshot) client.setQueryData(discoveryQuery(ref, []).queryKey, response);
    }, () => live && setError(true));
    return () => { live = false; };
  }, [ref, revision, after, attempt]);

  useEffect(() => {
    if (!ref || !extraKey) return;
    let live = true;
    dataSource.startDiscovery(ref, extraGenres).then((response) => {
      if (live) client.setQueryData(query.queryKey, response);
    }, () => { /* Expansion failure must not hide the completed base matches. */ });
    return () => { live = false; };
  }, [ref, extraKey, attempt]);

  useEffect(() => {
    if (!snapshot) return;
    setReference(snapshot.reference);
    if (snapshot.revision !== revision) void navigate({ search: { ref: snapshot.reference.id, revision: snapshot.revision }, replace: true });
  }, [snapshot?.revision]);

  useEffect(() => {
    if (reference) addHistory(reference);
  }, [reference?.id]);

  // Rescan: every match for this song is checked again from scratch, then the rebuilt list replaces this one.
  const rescan = useMutation({
    mutationFn: (id: string) => dataSource.rescan(id),
    onSuccess: (r, id) => {
      if (r.started && r.after) {
        client.setQueryData(discoveryQuery(id, [], undefined, r.after).queryKey, r.discovery);
        void navigate({ search: { ref: id, after: r.after } });
        return;
      }
      toast(
        r.reason === "recent"
          ? `These matches were rebuilt moments ago. Try again in ${r.waitMinutes ?? 10} min.`
          : r.reason === "running"
            ? "This song is already being rescanned."
            : r.reason === "busy"
              ? "Lots of songs are being checked right now. Try again in a few minutes."
              : "Rescanning isn't available right now.",
      );
    },
    onError: () => toast.error("Couldn't start the rescan. Please try again."),
  });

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
    [ready, rankable, refWithChords, weights, filters],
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
    [ready, rankable, refWithChords, weights],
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
    [candidates, onlineGenres, filters.genres],
  );

  const isMobile = useIsMobile();
  const refArtist = reference?.artist ?? "this artist";
  const chips = activeChips(filters, refArtist, setFilters);
  const resetAll = () => setFilters(DEFAULT_FILTERS);
  // Filter changes are staged in the panel and only take effect when "Apply filters" is pressed.
  const openFilters = (open: boolean) => {
    if (open) { setDraftFilters(filters); setDraftWeights(weights); }
    setFiltersOpen(open);
  };
  const applyDraft = () => {
    setFilters({ ...draftFilters, sort: filters.sort });
    setWeights(draftWeights);
    setFiltersOpen(false);
  };
  const panel = (
    <FiltersPanel
      filters={draftFilters}
      setFilters={setDraftFilters}
      weights={draftWeights}
      setWeights={setDraftWeights}
      referenceArtist={refArtist}
      artists={artists}
      genres={genres}
      onReset={() => setDraftFilters(DEFAULT_FILTERS)}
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
                  {ready && (
                    <AlertDialog>
                      <AlertDialogTrigger asChild>
                        <button
                          type="button"
                          disabled={rescan.isPending}
                          aria-label="Rescan matches for this song"
                          className="inline-flex min-h-11 items-center gap-2 rounded-full border border-border bg-card px-4 py-2 text-sm font-medium hover:border-primary hover:text-primary disabled:opacity-60"
                        >
                          <RefreshCw className={`h-4 w-4 ${rescan.isPending ? "animate-spin" : ""}`} /> Rescan
                        </button>
                      </AlertDialogTrigger>
                      <AlertDialogContent className="border-border bg-card">
                        <AlertDialogHeader>
                          <AlertDialogTitle>Rescan every match?</AlertDialogTitle>
                          <AlertDialogDescription>
                            We'll look for songs again and re-check each one from scratch — meaning, style and sound —
                            then rebuild this list. It usually takes a minute or two.
                          </AlertDialogDescription>
                        </AlertDialogHeader>
                        <AlertDialogFooter>
                          <AlertDialogCancel>Cancel</AlertDialogCancel>
                          <AlertDialogAction onClick={() => rescan.mutate(snapshot.reference.id)}>
                            Rescan
                          </AlertDialogAction>
                        </AlertDialogFooter>
                      </AlertDialogContent>
                    </AlertDialog>
                  )}
                  <Sheet open={filtersOpen} onOpenChange={openFilters}>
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
                      <div className="sticky bottom-0 -mx-6 mt-2 border-t border-border bg-card px-6 pb-2 pt-3">
                        <button
                          type="button"
                          onClick={applyDraft}
                          className="min-h-11 w-full rounded-full bg-primary px-4 py-2 text-sm font-bold text-primary-foreground hover:opacity-90"
                        >
                          Apply filters
                        </button>
                      </div>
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
                {(!ready && error) || shared.data.status === "unavailable" ? (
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
                    stage={progress.stage}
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
  if (!f.sameLanguage)
    out.push({ label: "Any language", remove: () => set((p) => ({ ...p, sameLanguage: true })) });
  if (f.years[0] !== YEAR_BOUNDS[0] || f.years[1] !== YEAR_BOUNDS[1])
    out.push({ label: `${f.years[0]}–${f.years[1]}`, remove: () => set((p) => ({ ...p, years: [...YEAR_BOUNDS] })) });
  return out;
}

const LOADING_PHRASES: [number, string[]][] = [
  [15, ["Gathering songs to compare…", "Listening for kindred tracks…"]],
  [45, ["Scanning chorus hooks…", "Feeling out the tempo…", "Comparing chords and keys…"]],
  [75, ["Reading the lyrics' mood…", "Tracing instruments and textures…", "Matching style and genre…"]],
  [101, ["Weighing every match…", "Lining up your closest matches…"]],
];

function LoadingBar({ pct, stage }: { pct: number; stage: string }) {
  const [tick, setTick] = useState(0);
  const [playing, setPlaying] = useState(false);
  useEffect(() => {
    setPlaying(!window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  }, []);
  useEffect(() => {
    if (!playing) return;
    const id = setInterval(() => setTick((t) => t + 1), 2800);
    return () => clearInterval(id);
  }, [playing]);
  const group = (LOADING_PHRASES.find(([max]) => pct < max) ?? LOADING_PHRASES[LOADING_PHRASES.length - 1]!)[1];
  const phrase = group[tick % group.length]!;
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
        <div className="mb-2.5 grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 text-sm">
          <span key={phrase} className="fade-up min-w-0 truncate font-medium">{phrase}</span>
          <span className="font-display font-bold tabular-nums text-primary">{pct}%</span>
        </div>
        <div className="h-2 overflow-hidden rounded-full bg-muted">
          <div
            className="h-full rounded-full bg-primary transition-[width] duration-500 ease-out"
            style={{ width: `${pct}%` }}
          />
        </div>
        <button
          type="button"
          onClick={() => setPlaying((p) => !p)}
          className="mt-2 text-xs text-muted-foreground underline-offset-2 hover:underline"
        >
          {playing ? "Pause messages" : "Play messages"}
        </button>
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

