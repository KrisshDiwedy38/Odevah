import { describe, expect, it } from "vitest";
import { makeSong } from "../scoring/testSongs";
import type { PerTrait, SongValues, WorkType } from "../scoring/types";
import { findInsights } from "./insights";
import { createLearnedScorer, traitKey } from "./learn";
import type { Cleared, Play } from "./types";

const NOW = 1_800_000_000_000;
const DAY = 24 * 60 * 60_000;
const targets: PerTrait<number> = { energy: 50, bpm: 110, dance: 0, vocals: 25, mood: 50 };
// Exactly on target for everything else, so only the value being tested can teach anything.
const onTarget: SongValues = { ...targets };

let playNumber = 0;
function makePlay(change: Partial<Play>): Play {
  playNumber++;
  return {
    id: `p${playNumber}`,
    sessionId: "session",
    songId: `song${playNumber}`,
    name: "Song",
    artists: `Artist ${playNumber}`,
    values: onTarget,
    targets,
    type: "Coding",
    focus: "Normal",
    point: 0.5,
    startingScore: 80,
    learnedScore: 0,
    listenedMs: 0,
    result: "finished",
    reason: null,
    ignored: false,
    isTest: false,
    date: NOW,
    ...change,
  };
}

// Skips the loud songs and finishes the quiet ones, 10 songs a session.
function skipsLoudSongs(sessions: number, change: Partial<Play> = {}): Play[] {
  return Array.from({ length: sessions * 10 }, (_, i) => {
    const isLoud = i % 2 === 0;
    return makePlay({
      sessionId: `session${Math.floor(i / 10)}`,
      values: { ...onTarget, energy: isLoud ? 80 : 20 },
      result: isLoud ? "skipped early" : "finished",
      ...change,
    });
  });
}

const scorer = (plays: Play[], type: WorkType = "Coding", cleared: Cleared = {}, now = NOW) =>
  createLearnedScorer(plays, { type, focus: "Normal" }, targets, cleared, now);
const loudSong = makeSong("loud", { ...onTarget, energy: 90 }, "Nobody");
const quietSong = makeSong("quiet", { ...onTarget, energy: 10 }, "Nobody");

describe("createLearnedScorer", () => {
  it("lowers songs like the skipped ones and raises songs like the finished ones", () => {
    const score = scorer(skipsLoudSongs(3));
    expect(score(loudSong, targets)).toBeCloseTo(-12); // all of the 12 points for types of songs
    expect(score(quietSong, targets)).toBeCloseTo(12);
  });

  it("starts small and grows with more sessions", () => {
    const afterOne = scorer(skipsLoudSongs(1))(loudSong, targets);
    expect(afterOne).toBeCloseTo(-4); // 1 of the 3 sessions it needs
  });

  it("learns nothing about energy when loud and quiet songs do equally badly", () => {
    const plays = skipsLoudSongs(3, { result: "skipped early" });
    expect(scorer(plays)(loudSong, targets)).toBeCloseTo(0);
  });

  it("never goes past 25 points, however much is played", () => {
    const hated = makeSong("hated", { energy: 100, bpm: 200, dance: 0, vocals: 100, mood: 100 }, "Hated");
    const plays = skipsLoudSongs(10, { songId: "hated", artists: "Hated" }).map((play) =>
      play.result === "finished" ? { ...play, songId: "other", artists: "Other" } : play,
    );
    const points = scorer(plays)(hated, targets);
    expect(points).toBeCloseTo(-25); // 12 for the type of song, 6 for the artist, 7 for the song
  });

  it("lets Coding count for at most 15% in Study, however much is played", () => {
    const plays = skipsLoudSongs(30);
    expect(scorer(plays, "Study")(loudSong, targets)).toBeCloseTo(-12 * 0.15);
  });

  it("listens to Study itself once there's enough of it", () => {
    const study = skipsLoudSongs(3, { type: "Study" }).map((play): Play => ({
      ...play,
      result: play.result === "finished" ? "skipped early" : "finished",
    }));
    // Coding says loud is bad, Study says loud is good.
    expect(scorer([...skipsLoudSongs(30), ...study], "Study")(loudSong, targets)).toBeCloseTo(12);
  });

  it("counts an artist fully everywhere once they're skipped in 2 work types", () => {
    const skips = (type: WorkType, count: number) =>
      Array.from({ length: count }, (_, i) =>
        makePlay({ type, artists: "Annoying", sessionId: `${type}${i}`, result: "skipped early" }),
      );
    const song = makeSong("new", onTarget, "Annoying");
    expect(scorer(skips("Coding", 10), "Creative")(song, targets)).toBeCloseTo(-6 * 0.15);
    expect(scorer([...skips("Coding", 9), ...skips("Study", 1)], "Creative")(song, targets)).toBeCloseTo(-6);
  });

  it("ignores 'not now' and the skips behind 'Not feeling this?'", () => {
    const skip = { songId: "loud", result: "skipped early" } as const;
    const plays = [1, 2, 3].flatMap((n) => [
      makePlay({ ...skip, sessionId: `s${n}`, reason: "not now" }),
      makePlay({ ...skip, sessionId: `s${n}`, ignored: true }),
    ]);
    expect(scorer(plays)(loudSong, targets)).toBe(0);
  });

  it("blames only energy for 'too loud', not the artist or song", () => {
    const plays = Array.from({ length: 10 }, (_, i) =>
      makePlay({ songId: "loud", artists: "Nobody", sessionId: `s${i}`, result: "skipped early", reason: "too loud" }),
    );
    const sameSongOnTarget = makeSong("loud", onTarget, "Nobody");
    expect(scorer(plays)(sameSongOnTarget, targets)).toBeCloseTo(0);
    expect(scorer(plays)(loudSong, targets)).toBeLessThan(-5);
  });

  it("fades old plays", () => {
    const plays = skipsLoudSongs(3).slice(0, 10).map((play, i) => ({ ...play, sessionId: `s${i}` }));
    const fresh = scorer(plays)(loudSong, targets);
    const later = scorer(plays, "Coding", {}, NOW + 60 * DAY)(loudSong, targets);
    expect(later / fresh).toBeCloseTo(0.5);
  });

  it("forgets what was undone, and learns it again from newer plays", () => {
    const cleared = { [traitKey("Coding", "energy")]: NOW };
    expect(scorer(skipsLoudSongs(3), "Coding", cleared)(loudSong, targets)).toBeCloseTo(0);
    const newer = skipsLoudSongs(3, { date: NOW + 1 });
    expect(scorer(newer, "Coding", cleared, NOW + 1)(loudSong, targets)).toBeCloseTo(-12);
  });
});

describe("findInsights", () => {
  const usual = { Coding: targets, Study: targets, Creative: targets, Background: targets };

  it("says in plain words what it learned, and hides it after Undo", () => {
    const plays = skipsLoudSongs(3);
    const [first] = findInsights(plays, usual, {}, NOW);
    expect(first).toMatchObject({
      text: "You skip high-energy songs when coding",
      where: "Coding, Normal",
      sureness: "Sure",
      from: "30 songs in 3 sessions",
    });
    expect(findInsights(plays, usual, { [first.key]: NOW }, NOW)).toEqual([]);
  });

  it("has nothing to say about two plays", () => {
    expect(findInsights(skipsLoudSongs(1).slice(0, 2), usual, {}, NOW)).toEqual([]);
  });
});
