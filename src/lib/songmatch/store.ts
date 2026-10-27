import { useSyncExternalStore } from "react";
import { YEAR_BOUNDS } from "./catalog";
import type { Filters, Weights } from "./types";

export const DEFAULT_WEIGHTS: Weights = {
  vocals: 60, instrumentation: 50, genre: 40, mood: 70, tempo: 30, production: 60,
};
export const DEFAULT_FILTERS: Filters = {
  artistMode: "any",
  artists: [],
  popularity: [0, 100],
  preferUnderground: false,
  genres: [],
  years: [...YEAR_BOUNDS],
  sort: "best",
};

/** Tiny localStorage-backed store usable across routes. */
function createStore<T>(key: string, initial: T) {
  let value = initial;
  let loaded = false;
  const subs = new Set<() => void>();
  const load = () => {
    if (loaded || typeof window === "undefined") return;
    loaded = true;
    try {
      const raw = localStorage.getItem(key);
      if (raw) value = { ...initial, ...JSON.parse(raw) } as T;
      if (Array.isArray(initial) && raw) value = JSON.parse(raw);
    } catch { /* ignore */ }
  };
  return {
    subscribe(cb: () => void) {
      subs.add(cb);
      if (!loaded) { load(); queueMicrotask(cb); }
      return () => subs.delete(cb);
    },
    get: () => value,
    set(next: T | ((v: T) => T)) {
      value = typeof next === "function" ? (next as (v: T) => T)(value) : next;
      try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* ignore */ }
      subs.forEach((s) => s());
    },
    initial,
  };
}

const savedStore = createStore<string[]>("songmatch:saved", []);
const filtersStore = createStore<Filters>("songmatch:filters", DEFAULT_FILTERS);
const weightsStore = createStore<Weights>("songmatch:weights", DEFAULT_WEIGHTS);

function useStore<T>(s: ReturnType<typeof createStore<T>>) {
  const v = useSyncExternalStore(s.subscribe, s.get, () => s.initial);
  return [v, s.set] as const;
}

export const useSaved = () => useStore(savedStore);
export const useFilters = () => useStore(filtersStore);
export const useWeights = () => useStore(weightsStore);
