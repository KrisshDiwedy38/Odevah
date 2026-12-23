import { BIG_ENERGY_JUMP, PENALTY, PICK_FROM_TOP, PICK_WITHIN_POINTS, TEST_SONGS } from "../config";
import { splitArtists } from "./artists";
import { scoreSong } from "./score";
import { libraryBpmRange, targetsAt, weightsFor, type SessionPlan } from "./targets";
import type { PerTrait, PlannedSong, ScorableSong } from "./types";

// Everything the picker needs to know about the past.
export interface PickerMemory {
  recentPlaylistIds: Set<string>;
  recentlyPlayedIds: Set<string>;
  playCounts: Map<string, number>;
  testRate: number;
  learnedScore: (song: ScorableSong, targets: PerTrait<number>) => number;
}

export interface BuildRequest {
  pool: ScorableSong[];
  plan: SessionPlan;
  memory: PickerMemory;
  totalMs: number;
  fromMs: number; // 0 for a new session, later when only the rest is being built
  previous: ScorableSong | null; // the song that will play just before
  usedIds: Set<string>; // songs already in this session
  random?: () => number;
}

interface Candidate {
  song: ScorableSong;
  startingScore: number;
  learnedScore: number;
  score: number;
}

function penalty(song: ScorableSong, previous: ScorableSong | null, memory: PickerMemory): number {
  let points = 0;
  if (memory.recentPlaylistIds.has(song.id)) points += PENALTY.inRecentPlaylist;
  else if (memory.recentlyPlayedIds.has(song.id)) points += PENALTY.playedRecently;

  if (previous) {
    const previousArtists = splitArtists(previous.artists);
    if (splitArtists(song.artists).some((artist) => previousArtists.includes(artist))) points += PENALTY.sameArtist;

    const { energy } = song.values;
    const before = previous.values.energy;
    if (energy !== null && before !== null && Math.abs(energy - before) > BIG_ENERGY_JUMP) points += PENALTY.energyJump;
  }
  return points;
}

// Picks one of the best few at random. The closer a song is to the best score, the likelier it is.
function pickFromTop(ranked: Candidate[], random: () => number): Candidate {
  const best = ranked[0].score;
  const top = ranked.slice(0, PICK_FROM_TOP).filter((c) => best - c.score <= PICK_WITHIN_POINTS);
  const chances = top.map((c) => PICK_WITHIN_POINTS - (best - c.score) + 1);
  let roll = random() * chances.reduce((sum, chance) => sum + chance, 0);
  for (let i = 0; i < top.length; i++) {
    roll -= chances[i];
    if (roll < 0) return top[i];
  }
  return top[0];
}

// A song we know little about that still fits well enough to try.
function pickTestSong(ranked: Candidate[], memory: PickerMemory, random: () => number): Candidate | null {
  const best = ranked[0].score;
  const options = ranked.filter(
    (c) => best - c.score <= TEST_SONGS.withinPoints && (memory.playCounts.get(c.song.id) ?? 0) <= TEST_SONGS.maxPlays,
  );
  return options.length > 0 ? options[Math.floor(random() * options.length)] : null;
}

// Fills the session from `fromMs` to `totalMs`, one song at a time. Returns a
// shorter list if the pool runs out. Reasons are added later, once the whole
// list is known.
export function buildPlaylist(request: BuildRequest): PlannedSong[] {
  const { pool, plan, memory, totalMs, fromMs, usedIds, random = Math.random } = request;
  const libraryBpm = libraryBpmRange(pool);
  const weights = weightsFor(plan);
  const remaining = new Map(pool.filter((song) => !usedIds.has(song.id)).map((song) => [song.id, song]));

  const playlist: PlannedSong[] = [];
  let previous = request.previous;
  let timeMs = fromMs;

  while (timeMs < totalMs && remaining.size > 0) {
    const point = timeMs / totalMs;
    const targets = targetsAt(plan, point, libraryBpm);

    const ranked = [...remaining.values()]
      .map((song): Candidate => {
        const startingScore = scoreSong(song.values, targets, weights);
        const learnedScore = memory.learnedScore(song, targets);
        return { song, startingScore, learnedScore, score: startingScore + learnedScore - penalty(song, previous, memory) };
      })
      .sort((a, b) => b.score - a.score);

    const tryTest = point < TEST_SONGS.onlyBefore && random() < memory.testRate;
    const testSong = tryTest ? pickTestSong(ranked, memory, random) : null;
    const { song, startingScore, learnedScore } = testSong ?? pickFromTop(ranked, random);

    playlist.push({ ...song, point, targets, startingScore, learnedScore, isTest: testSong !== null, reason: "" });
    remaining.delete(song.id);
    previous = song;
    timeMs += song.durationMs;
  }

  return playlist;
}
