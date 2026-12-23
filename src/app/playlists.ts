import { addReasons } from "../scoring/reasons";
import { buildPlaylist } from "../scoring/buildPlaylist";
import { scoreSong } from "../scoring/score";
import { NO_TWEAK, targetsAt, weightsFor } from "../scoring/targets";
import { WORK_TYPES, type PerTrait, type PlannedSong, type ScorableSong, type WorkType } from "../scoring/types";
import { createPickerMemory, type History } from "../learning/history";
import type { Play } from "../learning/types";
import type { RestRequest } from "../session/engine";
import type { Settings } from "../storage/settings";

export function totalLength(songs: { durationMs: number }[]): number {
  return songs.reduce((sum, song) => sum + song.durationMs, 0);
}

// Everything except songs marked "Bored of it" in the last month.
export function availableSongs(songs: ScorableSong[], settings: Settings, now: number): ScorableSong[] {
  return songs.filter((song) => (settings.restUntil[song.id] ?? 0) < now);
}

// Builds a whole playlist, or the rest of one that's already playing.
export function makePlaylist(
  songs: ScorableSong[],
  request: RestRequest,
  history: History,
  settings: Settings,
): PlannedSong[] {
  const now = Date.now();
  const memory = createPickerMemory(request.plan, history, settings, now);
  const playlist = buildPlaylist({ ...request, pool: availableSongs(songs, settings, now), memory });
  return addReasons(playlist, history);
}

const SONGS_THAT_FIT = 5;

// For the levels page: the songs closest to where the sliders are right now.
export function findMatches(songs: ScorableSong[], type: WorkType, levels: PerTrait<number>): ScorableSong[] {
  const weights = weightsFor({ type, focus: "Normal", levels, tweak: NO_TWEAK });
  return songs
    .map((song) => ({ song, score: scoreSong(song.values, levels, weights) }))
    .sort((a, b) => b.score - a.score)
    .slice(0, SONGS_THAT_FIT)
    .map(({ song }) => song);
}

// What each work type usually aims for, halfway through in Normal focus.
export function usualTargets(settings: Settings): Record<WorkType, PerTrait<number>> {
  const entries = WORK_TYPES.map((type) => [
    type,
    targetsAt({ type, focus: "Normal", levels: settings.levels[type], tweak: NO_TWEAK }, 0.5, null),
  ]);
  return Object.fromEntries(entries) as Record<WorkType, PerTrait<number>>;
}

// Being in a list the user regenerated is a very faint sign against a song.
export function regeneratedPlays(songs: PlannedSong[], type: WorkType, focus: Play["focus"], now: number): Play[] {
  const sessionId = crypto.randomUUID();
  return songs.map((song) => ({
    id: crypto.randomUUID(),
    sessionId,
    songId: song.id,
    name: song.name,
    artists: song.artists,
    values: song.values,
    targets: song.targets,
    type,
    focus,
    point: song.point,
    startingScore: song.startingScore,
    learnedScore: song.learnedScore,
    listenedMs: 0,
    result: "regenerated",
    reason: null,
    ignored: false,
    isTest: song.isTest,
    date: now,
  }));
}
