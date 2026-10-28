/** Browser-only: downloads a song's 30s preview and estimates its chords. Call from effects/handlers only. */
import { analyseSamples, type ChordInfo } from "./chords";

const KEY = "songmatch:chords:v1";
const SR = 22050;
let cache: Record<string, ChordInfo> | null = null;
const inflight = new Map<string, Promise<ChordInfo>>();
let running = 0;
const queue: (() => void)[] = [];

function load() {
  if (cache) return cache;
  try { cache = JSON.parse(localStorage.getItem(KEY) ?? "{}"); } catch { cache = {}; }
  return cache!;
}
function save(id: string, info: ChordInfo) {
  const c = load();
  if (info.status !== "unavailable") c[id] = info; // retry network failures later
  try { localStorage.setItem(KEY, JSON.stringify(c)); } catch { /* full */ }
}

export const cachedChords = (id: string): ChordInfo | undefined => load()[id];

async function run(previewUrl: string): Promise<ChordInfo> {
  const res = await fetch(previewUrl);
  if (!res.ok) return { status: "unavailable" };
  const buf = await res.arrayBuffer();
  const ctx = new OfflineAudioContext(1, SR, SR);
  const audio = await ctx.decodeAudioData(buf);
  const ch0 = audio.getChannelData(0);
  const mono = new Float32Array(ch0.length);
  for (let c = 0; c < audio.numberOfChannels; c++) {
    const d = audio.getChannelData(c);
    for (let i = 0; i < d.length; i++) mono[i] = mono[i]! + d[i]! / audio.numberOfChannels;
  }
  // yield so the page stays responsive before the heavy part
  await new Promise((r) => setTimeout(r, 0));
  return analyseSamples(mono, audio.sampleRate);
}

/** Two analyses at a time; results cached per track in this browser. */
export function analyseChords(id: string, previewUrl?: string): Promise<ChordInfo> {
  const hit = load()[id];
  if (hit) return Promise.resolve(hit);
  if (!previewUrl) return Promise.resolve({ status: "unavailable" });
  const existing = inflight.get(id);
  if (existing) return existing;
  const p = new Promise<ChordInfo>((resolve) => {
    const go = () => {
      running++;
      run(previewUrl)
        .catch((): ChordInfo => ({ status: "unavailable" }))
        .then((info) => { save(id, info); inflight.delete(id); resolve(info); })
        .finally(() => { running--; queue.shift()?.(); });
    };
    if (running < 2) go(); else queue.push(go);
  });
  inflight.set(id, p);
  return p;
}
