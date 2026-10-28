import { useEffect, useState } from "react";
import { lookupItunes, type ItunesMatch } from "./itunes.functions";
import type { Track } from "./types";

const cache = new Map<string, Promise<ItunesMatch | null>>();
const done = new Map<string, ItunesMatch | null>();

export function getItunes(track: Track): Promise<ItunesMatch | null> {
  if (track.fictional) return Promise.resolve(null);
  let p = cache.get(track.id);
  if (!p) {
    p = lookupItunes({ data: { title: track.title, artist: track.artist } })
      .catch(() => null)
      .then((m) => (done.set(track.id, m), m));
    cache.set(track.id, p);
  }
  return p;
}

export function useItunes(track: Track): ItunesMatch | null {
  const [m, setM] = useState<ItunesMatch | null>(() => done.get(track.id) ?? null);
  useEffect(() => {
    let live = true;
    setM(done.get(track.id) ?? null);
    getItunes(track).then((r) => live && setM(r));
    return () => {
      live = false;
    };
  }, [track]);
  return m;
}
