import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("./provider-pacing.server", () => ({ providerPace: vi.fn() }));
vi.mock("./open-data.server", () => ({ listenerSimilar: vi.fn().mockResolvedValue([]) }));
vi.mock("./apple.server", () => ({ applePreview: vi.fn().mockResolvedValue(null) }));

const original = { id: 3185623211, title: "Jumping Machine (跳楼机)", artist: { id: 9630336, name: "LBI" } };
const plot = { id: 3261975171, title: "烂片剧情", artist: { id: 140894662, name: "LBI利比" } };
const remix = { id: 3387700481, title: "Jumping Machine（跳楼机）-WUKONG Remix", title_short: "Jumping Machine", artist: original.artist };

beforeEach(() => {
  vi.resetModules();
  vi.stubGlobal("fetch", vi.fn(async (url: string) => {
    const path = new URL(url);
    const q = path.searchParams.get("q");
    let data: unknown[] = [];
    if (path.pathname === "/search/artist") data = [original.artist, plot.artist];
    if (path.pathname === "/artist/9630336/top") data = [original];
    if (path.pathname === "/artist/140894662/top") data = [{ ...plot, id: 1787072937, title: "小城夏天" }];
    if (path.pathname === "/search" && q === "LBI利比") data = [plot];
    if (path.pathname === "/search" && q === `${original.title} LBI`) data = [original, remix,
      { ...remix, id: 99, artist: { id: 99, name: "Unrelated performer" } }];
    return new Response(JSON.stringify({ data }), { status: 200 });
  }));
} );

describe("catalog candidate discovery", () => {
  it("keeps 烂片剧情 when the alias top list is truncated", async () => {
    const { candidateList, toTrack } = await import("./deezer.server");
    const candidates = await candidateList(toTrack(original));
    expect(candidates.map((t) => t.id)).toContain("3261975171");
    const queries = vi.mocked(fetch).mock.calls.map(([url]) => new URL(String(url)).searchParams.get("q"));
    expect(queries).toContain("LBI利比");
    expect(queries).not.toContain('artist:"LBI利比"');
  });

  it("includes the WUKONG remix, excludes the original and unrelated performers", async () => {
    const { candidateList, toTrack } = await import("./deezer.server");
    const candidates = await candidateList(toTrack(original));
    expect(candidates.find((t) => t.id === "3387700481")?.title).toBe(remix.title);
    expect(candidates.map((t) => t.id)).not.toContain("3185623211");
    expect(candidates.map((t) => t.id)).not.toContain("99");
  });
});