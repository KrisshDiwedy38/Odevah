import { describe, expect, it } from "vitest";
import { DEFAULT_LEVELS } from "../config";
import { buildPlaylist, type BuildRequest, type PickerMemory } from "./buildPlaylist";
import { NO_TWEAK, type SessionPlan } from "./targets";
import { makeLibrary, makeSong, seededRandom } from "./testSongs";
import type { Focus, PlannedSong, Trait, WorkType } from "./types";

const HOUR = 60 * 60_000;
const noMemory: PickerMemory = {
  recentPlaylistIds: new Set(),
  recentlyPlayedIds: new Set(),
  playCounts: new Map(),
  testRate: 0,
  learnedScore: () => 0,
};
const planFor = (type: WorkType, focus: Focus = "Normal"): SessionPlan => ({
  type,
  focus,
  levels: DEFAULT_LEVELS[type],
  tweak: NO_TWEAK,
});
const library = makeLibrary(600);

function build(change: Partial<BuildRequest> = {}): PlannedSong[] {
  return buildPlaylist({
    pool: library,
    plan: planFor("Coding"),
    memory: noMemory,
    totalMs: HOUR,
    fromMs: 0,
    previous: null,
    usedIds: new Set(),
    random: seededRandom(7),
    ...change,
  });
}
const total = (songs: PlannedSong[]) => songs.reduce((sum, song) => sum + song.durationMs, 0);
const average = (songs: PlannedSong[], trait: Trait) =>
  songs.reduce((sum, song) => sum + song.values[trait]!, 0) / songs.length;
const ids = (songs: PlannedSong[]) => songs.map((song) => song.id);

describe("buildPlaylist", () => {
  it("fills the session without going a whole song over", () => {
    const songs = build();
    expect(total(songs)).toBeGreaterThanOrEqual(HOUR);
    expect(total(songs) - songs[songs.length - 1].durationMs).toBeLessThan(HOUR);
  });

  it("never repeats a song, or picks one that was already used", () => {
    const first = ids(build());
    expect(new Set(first).size).toBe(first.length);
    const second = ids(build({ usedIds: new Set(first) }));
    expect(second.filter((id) => first.includes(id))).toEqual([]);
  });

  it("only fills the time that's left when rebuilding", () => {
    const songs = build({ fromMs: HOUR * 0.75 });
    expect(songs[0].point).toBe(0.75);
    expect(songs).toHaveLength(5); // 15 minutes of 200 second songs
  });

  it("returns a short list when the library runs out", () => {
    expect(build({ pool: library.slice(0, 3) })).toHaveLength(3);
  });

  it("makes Deep calmer and less vocal than Light", () => {
    const deep = build({ plan: planFor("Coding", "Deep") });
    const light = build({ plan: planFor("Coding", "Light") });
    expect(average(light, "energy") - average(deep, "energy")).toBeGreaterThan(20);
    expect(average(light, "vocals") - average(deep, "vocals")).toBeGreaterThan(15);
  });

  it("follows the Coding curve: up through the middle, down at the end", () => {
    const songs = build();
    const middle = songs.filter((song) => song.point > 0.6 && song.point < 0.85);
    expect(average(middle, "energy")).toBeGreaterThan(average(songs.slice(0, 3), "energy"));
    expect(songs[songs.length - 1].values.energy!).toBeLessThan(average(middle, "energy"));
  });

  it("avoids songs from recent playlists when others fit as well", () => {
    const fresh = Array.from({ length: 10 }, (_, i) => makeSong(`new${i}`));
    const recent = Array.from({ length: 10 }, (_, i) => makeSong(`old${i}`));
    const memory = { ...noMemory, recentPlaylistIds: new Set(recent.map((song) => song.id)) };
    const songs = build({ pool: [...recent, ...fresh], memory, totalMs: 200_000 * 6 });
    expect(ids(songs).every((id) => id.startsWith("new"))).toBe(true);
  });

  it("doesn't play the same artist twice in a row when it can help it", () => {
    const pool = Array.from({ length: 40 }, (_, i) => makeSong(`s${i}`, {}, i % 2 ? "Odd" : "Even"));
    const artists = build({ pool, totalMs: 200_000 * 10 }).map((song) => song.artists);
    expect(artists.some((artist, i) => artist === artists[i - 1])).toBe(false);
  });

  it("only tries out unknown songs in the first 30%", () => {
    const songs = build({ memory: { ...noMemory, testRate: 1 } });
    expect(songs.filter((song) => song.isTest).length).toBeGreaterThan(0);
    expect(songs.every((song) => song.isTest === song.point < 0.3)).toBe(true);
  });
});
