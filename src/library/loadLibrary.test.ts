import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { CachedLookup } from "./featureCache";
import { emptySpotifyCopy, loadLibrary, type Library } from "./loadLibrary";

// Vitest runs in Node, which has no IndexedDB, so a Map stands in for the
// storage. The expiry rule (isFresh) is still the real one.
const storage = vi.hoisted(() => new Map<string, unknown>());
vi.mock("./featureCache", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./featureCache")>()),
  readCache: async () => new Map(storage),
  writeCache: async (rows: CachedLookup[]) => rows.forEach((row) => storage.set(row.id, row)),
}));

const DAY = 24 * 60 * 60 * 1000;

let liked: object[];
let playlistSongs: object[];
let reccoHas: Set<string>;
let reccoIsDown: boolean;
let lookedUp: string[];

const song = (id: string, isrc = id) => ({
  id,
  name: `Name ${id}`,
  artists: [{ name: "Artist" }],
  duration_ms: 200_000,
  external_ids: { isrc },
});

async function answer(url: string): Promise<Response> {
  const { hostname, pathname, searchParams } = new URL(url);
  if (hostname === "api.reccobeats.com") {
    if (reccoIsDown) return new Response("{}", { status: 429 });
    const ids = searchParams.get("ids")!.split(",");
    lookedUp.push(...ids);
    const content = ids
      .filter((id) => reccoHas.has(id))
      .map((id) => ({ href: `https://open.spotify.com/track/${id}`, tempo: 100 }));
    return Response.json({ content });
  }
  if (pathname === "/v1/me") return Response.json({ id: "me" });
  if (pathname === "/v1/me/tracks") return Response.json({ items: liked.map((track) => ({ track })), next: null });
  if (pathname === "/v1/me/playlists") {
    return Response.json({ items: [{ id: "p", name: "Mine", owner: { id: "me" } }], next: null });
  }
  return Response.json({ items: playlistSongs.map((item) => ({ item })), next: null });
}

// One visit to the app, starting with nothing in memory.
async function visit(untickedIds = new Set<string>()): Promise<Library> {
  let latest: Library | undefined;
  lookedUp = [];
  const promise = loadLibrary("token", untickedIds, emptySpotifyCopy(), (l) => (latest = l), new AbortController().signal);
  await vi.runAllTimersAsync();
  await promise;
  return latest!;
}

beforeEach(() => {
  storage.clear();
  liked = [song("found"), song("missing")];
  playlistSongs = [];
  reccoHas = new Set(["found"]);
  reccoIsDown = false;
  vi.useFakeTimers();
  vi.stubGlobal("fetch", answer);
  vi.spyOn(console, "warn").mockImplementation(() => undefined);
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("saved song data", () => {
  it("makes no lookups on the second visit, with the same counts", async () => {
    const first = await visit();
    expect(lookedUp.sort()).toEqual(["found", "missing"]);
    const second = await visit();
    expect(lookedUp).toEqual([]);
    expect(first.counts).toEqual({ total: 2, withData: 1, notFound: 1, failed: 0 });
    expect(second.counts).toEqual(first.counts);
  });

  it("retries a not-found song after 30 days but not before", async () => {
    await visit();
    vi.advanceTimersByTime(29 * DAY);
    await visit();
    expect(lookedUp).toEqual([]);

    reccoHas.add("missing");
    vi.advanceTimersByTime(2 * DAY);
    const later = await visit();
    expect(lookedUp).toEqual(["missing"]);
    expect(later.counts).toEqual({ total: 2, withData: 2, notFound: 0, failed: 0 });
  });

  it("never looks a found song up again", async () => {
    await visit();
    vi.advanceTimersByTime(3650 * DAY);
    await visit();
    expect(lookedUp).not.toContain("found");
  });

  it("retries failed songs on the next visit", async () => {
    reccoIsDown = true;
    expect((await visit()).counts).toEqual({ total: 2, withData: 0, notFound: 0, failed: 2 });
    reccoIsDown = false;
    expect((await visit()).counts).toEqual({ total: 2, withData: 1, notFound: 1, failed: 0 });
  });
});

describe("song pool", () => {
  it("keeps the Liked copy when a playlist has the same recording", async () => {
    liked = [song("liked-copy", "SAME")];
    playlistSongs = [song("playlist-copy", "SAME"), song("only-in-playlist")];
    const { songs } = await visit();
    expect(songs.map((s) => s.id)).toEqual(["liked-copy", "only-in-playlist"]);
  });

  it("leaves out songs from an unticked playlist", async () => {
    playlistSongs = [song("only-in-playlist")];
    expect((await visit()).songs.map((s) => s.id)).toContain("only-in-playlist");
    expect((await visit(new Set(["p"]))).songs.map((s) => s.id)).not.toContain("only-in-playlist");
  });

  it("stops at 5,000 songs", async () => {
    liked = Array.from({ length: 5100 }, (_, i) => song(`s${i}`));
    expect((await visit()).counts.total).toBe(5000);
  });
});
