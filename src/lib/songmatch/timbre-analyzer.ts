/** Browser-only: scans a 30s preview locally for a rough acoustic profile. Audio never leaves the device. */
import { analyseTimbre, type TimbreInfo } from "./timbre";

const KEY = "songmatch:timbre:v2";
let cache: Record<string, TimbreInfo> | null = null;
const inflight = new Map<string, Promise<TimbreInfo>>();

function load() {
  if (cache) return cache;
  try { cache = JSON.parse(localStorage.getItem(KEY) ?? "{}"); } catch { cache = {}; }
  return cache!;
}

let active = 0;
const queue: (() => void)[] = [];
async function run(url: string): Promise<TimbreInfo> {
  if (active >= 2) await new Promise<void>((r) => queue.push(r));
  active++;
  try { return await scan(url); } finally { active--; queue.shift()?.(); }
}

async function scan(url: string): Promise<TimbreInfo> {
  const res = await fetch(url);
  if (!res.ok) return { status: "unavailable" };
  const ctx = new OfflineAudioContext(1, 22050, 22050);
  const audio = await ctx.decodeAudioData(await res.arrayBuffer());
  const n = audio.numberOfChannels, mono = new Float32Array(audio.length);
  for (let c = 0; c < n; c++) { const d = audio.getChannelData(c); for (let i = 0; i < d.length; i++) mono[i] = mono[i]! + d[i]! / n; }
  await new Promise((r) => setTimeout(r, 0));
  return analyseTimbre(mono, audio.sampleRate);
}

export function scanTimbre(id: string, previewUrl?: string): Promise<TimbreInfo> {
  const hit = load()[id];
  if (hit) return Promise.resolve(hit);
  if (!previewUrl) return Promise.resolve({ status: "unavailable" });
  let p = inflight.get(id);
  if (!p) {
    p = run(previewUrl).catch((): TimbreInfo => ({ status: "unavailable" })).then((info) => {
      inflight.delete(id);
      if (info.status !== "unavailable") { load()[id] = info; try { localStorage.setItem(KEY, JSON.stringify(load())); } catch { /* full */ } }
      return info;
    });
    inflight.set(id, p);
  }
  return p;
}
