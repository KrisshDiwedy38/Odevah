import { afterEach, describe, expect, it, vi } from "vitest";
import { fetchPlaylists, fetchPlaylistTracks, fetchSavedTracks, type Track } from "./spotify";

const signal = new AbortController().signal;

function song(id: string | null, overrides: object = {}) {
  return {
    id,
    name: `Name ${id}`,
    artists: [{ name: "One" }, { name: "Two" }],
    duration_ms: 180_000,
    type: "track",
    external_ids: { isrc: `ISRC-${id}` },
    ...overrides,
  };
}

// Serves each path from a list, honouring the limit and offset it was asked for.
function spotifyHas(lists: Record<string, unknown[]>) {
  vi.stubGlobal("fetch", async (url: string) => {
    const { pathname, searchParams } = new URL(url);
    if (pathname === "/v1/me") return Response.json({ id: "krissh" });
    const list = lists[pathname.replace("/v1", "")];
    if (!list) return new Response("{}", { status: 404 });
    const offset = Number(searchParams.get("offset"));
    const end = offset + Number(searchParams.get("limit"));
    return Response.json({ items: list.slice(offset, end), next: end < list.length ? "https://next" : null });
  });
}

async function collect(pages: AsyncGenerator<Track[]>): Promise<Track[]> {
  const all: Track[] = [];
  for await (const page of pages) all.push(...page);
  return all;
}

afterEach(() => vi.unstubAllGlobals());

describe("fetchPlaylistTracks", () => {
  it("reads both the new `item` and the older `track` field", async () => {
    spotifyHas({ "/playlists/p/items": [{ item: song("new") }, { track: song("old") }] });
    const tracks = await collect(fetchPlaylistTracks("p", "token", signal));
    expect(tracks.map((t) => t.id)).toEqual(["new", "old"]);
    expect(tracks[0]).toEqual({
      id: "new",
      name: "Name new",
      artists: "One, Two",
      durationMs: 180_000,
      isrc: "ISRC-new",
    });
  });

  it("skips local files, podcast episodes and empty entries", async () => {
    spotifyHas({
      "/playlists/p/items": [
        { is_local: true, item: song("local-by-entry") },
        { item: song("local-by-song", { is_local: true }) },
        { item: song(null) },
        { item: song("podcast", { type: "episode", artists: undefined }) },
        { item: null },
        null,
        { item: song("real") },
      ],
    });
    const tracks = await collect(fetchPlaylistTracks("p", "token", signal));
    expect(tracks.map((t) => t.id)).toEqual(["real"]);
  });
});

describe("fetchSavedTracks", () => {
  it("loads every page, past the old 500 song limit", async () => {
    const saved = Array.from({ length: 730 }, (_, i) => ({ track: song(`s${i}`) }));
    spotifyHas({ "/me/tracks": saved });
    const tracks = await collect(fetchSavedTracks("token", signal));
    expect(tracks.map((t) => t.id)).toEqual(saved.map((s) => s.track.id));
  });

  it("copes with a song that has no ISRC", async () => {
    spotifyHas({ "/me/tracks": [{ track: song("a", { external_ids: undefined }) }] });
    expect((await collect(fetchSavedTracks("token", signal)))[0].isrc).toBeNull();
  });
});

describe("fetchPlaylists", () => {
  it("marks only the user's own playlists as readable, and reads either count field", async () => {
    spotifyHas({
      "/me/playlists": [
        { id: "a", name: "Mine", owner: { id: "krissh" }, items: { total: 12 } },
        null,
        { id: "b", name: "Mine, older format", owner: { id: "krissh" }, tracks: { total: 7 } },
        { id: "c", name: "Followed", owner: { id: "someone" } },
      ],
    });
    expect(await fetchPlaylists("token", signal)).toEqual([
      { id: "a", name: "Mine", trackCount: 12, canRead: true },
      { id: "b", name: "Mine, older format", trackCount: 7, canRead: true },
      { id: "c", name: "Followed", trackCount: null, canRead: false },
    ]);
  });
});
