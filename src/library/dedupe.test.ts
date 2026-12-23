import { describe, expect, it } from "vitest";
import type { Track } from "../api/spotify";
import { UniqueSongs } from "./dedupe";

function track(overrides: Partial<Track>): Track {
  return { id: "a", name: "Midnight", artists: "Nova", durationMs: 200_000, isrc: null, ...overrides };
}

function idsKept(...tracks: Track[]): string[] {
  const pool = new UniqueSongs();
  for (const t of tracks) pool.add(t);
  return pool.songs.map((s) => s.id);
}

describe("UniqueSongs", () => {
  it("removes the same Spotify ID even if everything else differs", () => {
    expect(idsKept(track({ id: "a" }), track({ id: "a", name: "Renamed", durationMs: 90_000 }))).toEqual(["a"]);
  });

  it("removes the same recording released under another ID and title", () => {
    const album = track({ id: "a", isrc: "USABC1234567" });
    const single = track({ id: "b", isrc: "usabc1234567", name: "Midnight (Single)", durationMs: 230_000 });
    expect(idsKept(album, single)).toEqual(["a"]);
  });

  it("removes the same title and artist when lengths are up to 2 seconds apart", () => {
    const first = track({ id: "a", isrc: "ONE" });
    expect(idsKept(first, track({ id: "b", isrc: "TWO", name: " midnight ", durationMs: 202_000 }))).toEqual(["a"]);
    expect(idsKept(first, track({ id: "b", isrc: "TWO", durationMs: 198_000 }))).toEqual(["a"]);
  });

  it("keeps the same title and artist when lengths are more than 2 seconds apart", () => {
    expect(idsKept(track({ id: "a" }), track({ id: "b", durationMs: 202_001 }))).toEqual(["a", "b"]);
  });

  it("keeps remixes and live versions, even at the same length", () => {
    expect(
      idsKept(
        track({ id: "a", isrc: "ONE" }),
        track({ id: "b", isrc: "TWO", name: "Midnight - Remix" }),
        track({ id: "c", isrc: "THREE", name: "Midnight - Live" }),
      ),
    ).toEqual(["a", "b", "c"]);
  });

  it("keeps the same title by a different artist", () => {
    expect(idsKept(track({ id: "a" }), track({ id: "b", artists: "Someone Else" }))).toEqual(["a", "b"]);
  });

  it("doesn't treat two songs with no ISRC as the same recording", () => {
    expect(idsKept(track({ id: "a" }), track({ id: "b", name: "Other song" }))).toEqual(["a", "b"]);
  });
});
