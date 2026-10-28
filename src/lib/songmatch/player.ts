import { useSyncExternalStore } from "react";
import { dataSource } from "./data-source";
import type { Track } from "./types";

export const PREVIEW_SECONDS = 30;
export type PlayerStatus = "loading" | "playing" | "paused" | "stopped" | "unavailable";

export interface PlayerState {
  track: Track | null;
  status: PlayerStatus;
  time: number;
  duration: number;
  seekable: boolean;
  demo: boolean;
}

const initial: PlayerState = { track: null, status: "stopped", time: 0, duration: PREVIEW_SECONDS, seekable: false, demo: false };
let state = initial;
let audio: HTMLAudioElement | null = null;
let token = 0;
const subs = new Set<() => void>();
const set = (patch: Partial<PlayerState>) => { state = { ...state, ...patch }; subs.forEach((s) => s()); };

function release() {
  if (!audio) return;
  audio.pause();
  audio.onended = audio.ontimeupdate = audio.onloadedmetadata = audio.onerror = null;
  audio = null;
}

function finish() {
  if (audio) { audio.pause(); audio.currentTime = 0; }
  set({ status: "stopped", time: 0 });
}

export async function play(track: Track) {
  const my = ++token;
  release();
  set({ track, status: "loading", time: 0, duration: PREVIEW_SECONDS, seekable: false, demo: false });
  const src = await dataSource.resolvePreview(track).catch(() => null);
  if (my !== token) return;
  if (!src) { set({ status: "unavailable" }); return; }
  const a = new Audio(src.url);
  audio = a;
  a.onloadedmetadata = () => set({ duration: Math.min(PREVIEW_SECONDS, a.duration || PREVIEW_SECONDS), seekable: a.seekable.length > 0 });
  a.ontimeupdate = () => {
    if (a.currentTime >= PREVIEW_SECONDS) finish();
    else set({ time: a.currentTime });
  };
  a.onended = finish;
  a.onerror = () => { if (my === token) { release(); set({ status: "unavailable", time: 0 }); } };
  set({ demo: src.demo });
  try {
    await a.play();
    if (my === token) set({ status: "playing" });
  } catch {
    if (my === token) { release(); set({ status: "unavailable" }); }
  }
}

export function pause() {
  if (audio && state.status === "playing") { audio.pause(); set({ status: "paused" }); }
}
export function resume() {
  if (!state.track) return;
  if (!audio) { void play(state.track); return; }
  audio.play().then(() => set({ status: "playing" }), () => set({ status: "unavailable" }));
}
export function stop() { token++; finish(); }
export function dismiss() { token++; release(); set(initial); }
export function seek(t: number) {
  if (audio && state.seekable) { audio.currentTime = Math.max(0, Math.min(t, state.duration)); set({ time: audio.currentTime }); }
}

/** Artwork click: toggles the same song, otherwise switches to the new one. */
export function toggle(track: Track) {
  if (state.track?.id === track.id) {
    if (state.status === "playing") return pause();
    if (state.status === "loading") return stop();
    if (state.status === "paused" || state.status === "stopped") return resume();
  }
  void play(track);
}

export const getPlayerState = () => state;
const subscribe = (cb: () => void) => { subs.add(cb); return () => subs.delete(cb); };
export const usePlayer = () => useSyncExternalStore(subscribe, getPlayerState, () => initial);
