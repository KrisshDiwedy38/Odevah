import { beforeEach, describe, expect, it } from "vitest";
import { DEFAULT_LEVELS } from "../config";
import type { Play } from "../learning/types";
import { NO_TWEAK, type SessionPlan } from "../scoring/targets";
import { makeSong } from "../scoring/testSongs";
import type { PlannedSong } from "../scoring/types";
import { countsAsSession, newSession, SessionEngine, type RestRequest, type SessionSummary, type SessionView } from "./engine";
import type { PlayerControls } from "./player";
import type { SavedSession } from "./sessionStore";

const SONG_MS = 200_000;
const plan: SessionPlan = { type: "Coding", focus: "Normal", levels: DEFAULT_LEVELS.Coding, tweak: NO_TWEAK };
const planned = (id: string): PlannedSong => ({
  ...makeSong(id),
  point: 0,
  targets: DEFAULT_LEVELS.Coding,
  startingScore: 80,
  learnedScore: 0,
  isTest: false,
  reason: "",
});

let clock: number;
let engine: SessionEngine;
let spotify: FakeSpotify;
let view: SessionView;
let plays: Play[];
let requests: RestRequest[];
let rested: string[];
let saved: SavedSession;
let summary: SessionSummary | null;
let ended: SavedSession;

// Behaves like Spotify's player: plays, queues, moves on by itself, and stops when nothing is queued.
class FakeSpotify implements PlayerControls {
  current: string | null = null;
  positionMs = 0;
  isPaused = true;
  queued: string[] = [];
  playRequests: string[] = [];

  report() {
    if (!this.current) return;
    engine.onPlayback({
      trackId: this.current,
      askedForId: null,
      isPaused: this.isPaused,
      positionMs: this.positionMs,
      durationMs: SONG_MS,
    });
  }
  private begin(id: string, positionMs: number) {
    this.current = id;
    this.positionMs = positionMs;
    this.isPaused = false;
    this.report();
  }
  async play(id: string, positionMs: number) {
    this.playRequests.push(id);
    this.queued = [];
    this.begin(id, positionMs);
  }
  async queue(id: string) {
    this.queued.push(id);
  }
  async next() {
    if (this.queued.length > 0) this.begin(this.queued.shift()!, 0);
  }
  async pause() {
    this.isPaused = true;
    this.report();
  }
  async resume() {
    this.isPaused = false;
    this.report();
  }
  async seek(positionMs: number) {
    this.positionMs = positionMs;
    this.report();
  }
  advance(ms: number) {
    if (this.isPaused) return;
    this.positionMs += ms;
    if (this.positionMs < SONG_MS) return;
    if (this.queued.length > 0) {
      this.begin(this.queued.shift()!, 0);
      return;
    }
    this.positionMs = 0;
    this.isPaused = true;
    this.report();
  }
}

function createEngine(session: SavedSession): SessionEngine {
  return new SessionEngine(
    session,
    {
      player: spotify,
      buildRest: (request) => {
        requests.push(request);
        const missing = Math.ceil((request.totalMs - request.fromMs) / SONG_MS);
        return Array.from({ length: missing }, (_, i) => planned(`extra${requests.length}-${i}`));
      },
      record: (play) => plays.push(play),
      changePlays: (ids, change) => {
        plays = plays.map((play) => (ids.includes(play.id) ? { ...play, ...change } : play));
      },
      restSong: (id) => rested.push(id),
      save: (session) => (saved = structuredClone(session)),
      onView: (next) => (view = next),
      onEnd: (session, result) => {
        ended = session;
        summary = result;
      },
      onPlaybackError: (err) => {
        throw err;
      },
    },
    () => clock,
  );
}

async function wait(seconds: number) {
  for (let i = 0; i < seconds * 2 && !summary; i++) {
    clock += 500;
    spotify.advance(500);
    engine.tick();
    await Promise.resolve();
  }
}

async function skip(times = 1) {
  for (let i = 0; i < times; i++) {
    engine.skip();
    await wait(1);
  }
}

beforeEach(async () => {
  clock = 1_800_000_000_000;
  spotify = new FakeSpotify();
  plays = [];
  requests = [];
  rested = [];
  summary = null;
  // 20 minutes is exactly 6 songs.
  const songs = ["a", "b", "c", "d", "e", "f"].map(planned);
  engine = createEngine(newSession(plan, 20, songs, clock));
  engine.start();
  await wait(1);
});

describe("SessionEngine", () => {
  it("plays every song in order without gaps, then ends", async () => {
    await wait(20 * 60);
    expect(summary).toMatchObject({ minutes: 20, songsPlayed: 6, skips: 0 });
    expect(plays.map((play) => play.songId)).toEqual(["a", "b", "c", "d", "e", "f"]);
    expect(plays.every((play) => play.result === "finished")).toBe(true);
    expect(spotify.playRequests).toEqual(["a"]); // the rest came from the queue
    expect(spotify.isPaused).toBe(true);
  });

  it("stops the clock while paused", async () => {
    engine.togglePlay();
    await wait(1);
    const before = view.remainingSeconds;
    await wait(60);
    expect(view).toMatchObject({ isPlaying: false, remainingSeconds: before });
    engine.togglePlay();
    await wait(10);
    expect(view.remainingSeconds).toBe(before - 10);
  });

  it("tells an early skip from a later one", async () => {
    await skip();
    await wait(40);
    await skip();
    expect(plays.map((play) => play.result)).toEqual(["skipped early", "skipped"]);
    expect(view.song.id).toBe("c");
  });

  it("uses Spotify's queue when the next song is already in it", async () => {
    await wait(190);
    expect(spotify.queued).toEqual(["b"]);
    await skip();
    expect(spotify.current).toBe("b");
    expect(spotify.queued).toEqual([]);
    expect(spotify.playRequests).toEqual(["a"]);
  });

  it("asks why after a skip, and stops asking after 10 seconds", async () => {
    await skip();
    expect(view.prompt).toBe("why");
    await wait(11);
    expect(view.prompt).toBeNull();
  });

  it("makes the rest quieter after 'too loud'", async () => {
    await skip();
    engine.answerWhy("too loud");
    expect(requests[requests.length - 1].plan.tweak.energy).toBe(-10);
    expect(view.song.id).toBe("b"); // the song that's on stays on
    expect(plays[0].reason).toBe("too loud");
  });

  it("rests a song the user is bored of", async () => {
    await skip();
    engine.answerWhy("bored");
    expect(rested).toEqual(["a"]);
  });

  it("offers a change after 3 skips in a row, then rebuilds and forgets those skips", async () => {
    await skip(2);
    expect(view.prompt).toBe("why");
    await skip();
    expect(view.prompt).toBe("switch");
    engine.changeMood("livelier");
    await wait(1);
    expect(view.plan.focus).toBe("Light");
    expect(plays.map((play) => play.ignored)).toEqual([true, true, true]);
    expect(view.song.id).toMatch(/^extra/);
    expect(view.prompt).toBeNull();
    expect(view.note).toContain("Switched.");
  });

  it("changes energy instead when there's no calmer focus left", async () => {
    engine = createEngine(newSession({ ...plan, focus: "Deep" }, 20, ["a", "b", "c", "d"].map(planned), clock));
    engine.start();
    await wait(1);
    await skip(3);
    engine.changeMood("calmer");
    expect(view.plan).toMatchObject({ focus: "Deep", tweak: { energy: -15 } });
  });

  it("doesn't count skips with a finished song in between", async () => {
    await skip(2);
    await wait(210);
    await skip();
    expect(view.prompt).toBe("why");
  });

  it("offers 30 more minutes at 90%, and fills them", async () => {
    await wait(17.9 * 60);
    expect(view.prompt).toBeNull();
    await wait(10);
    expect(view.prompt).toBe("extend");
    const before = view.remainingSeconds;
    engine.extend();
    expect(view.remainingSeconds).toBe(before + 30 * 60);
    await wait(35 * 60);
    expect(summary?.minutes).toBe(50);
  });

  it("carries on at the same place after a reload", async () => {
    await wait(250);
    const before = { song: view.song.id, remaining: view.remainingSeconds };
    spotify = new FakeSpotify();
    engine = createEngine(saved);
    engine.start();
    await wait(1);
    expect(view.song.id).toBe(before.song);
    // Saved every 5 seconds, so up to that much can be lost.
    expect(Math.abs(view.remainingSeconds - before.remaining)).toBeLessThanOrEqual(6);
    expect(spotify.positionMs).toBeGreaterThan(40_000);
  });

  it("goes back to the last song, and counts hearing it again as a replay", async () => {
    await wait(210);
    engine.previous();
    await wait(1);
    expect(view.song.id).toBe("a");
    await wait(205);
    expect(plays.map((play) => play.result)).toEqual(["finished", "replayed"]);
  });

  it("records nothing bad about the song that's cut off by ending early", async () => {
    await wait(60);
    engine.end(false);
    expect(plays.map((play) => play.result)).toEqual(["cancelled"]);
    expect(summary).toMatchObject({ minutes: 1, songsPlayed: 1, skips: 0 });
  });
});

describe("countsAsSession", () => {
  // Every session in these tests is 20 minutes long.
  it("doesn't count one that ended before half", async () => {
    await wait(9 * 60);
    engine.end(false);
    expect(countsAsSession(ended)).toBe(false);
  });

  it("counts one that ended after half", async () => {
    await wait(11 * 60);
    engine.end(false);
    expect(countsAsSession(ended)).toBe(true);
  });

  it("still counts after adding 30 minutes and ending soon after", async () => {
    await wait(18.5 * 60);
    engine.extend();
    await wait(60);
    engine.end(false);
    expect(countsAsSession(ended)).toBe(true);
  });
});
