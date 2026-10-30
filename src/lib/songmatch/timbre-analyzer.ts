/** Browser-only: scans a 30s preview locally for a rough acoustic profile. Audio never leaves the device. */
import { decodePreview } from "./preview-audio";
import { analyseTimbre, type TimbreInfo } from "./timbre";

const KEY = "songmatch:timbre:v3";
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
  if (active >= 4) await new Promise<void>((r) => queue.push(r));
  active++;
  try { return await scan(url); } finally { active--; queue.shift()?.(); }
}

async function scan(url: string): Promise<TimbreInfo> {
  const d = await decodePreview(url);
  if (!d) return { status: "unavailable" };
  await new Promise((r) => setTimeout(r, 0));
  return analyseTimbre(d.mono, d.sampleRate);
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
