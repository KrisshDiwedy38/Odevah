import { RECENT_LISTS, TEST_SONGS } from "../config";
import { targetsAt, type SessionPlan } from "../scoring/targets";
import type { PickerMemory } from "../scoring/buildPlaylist";
import type { WorkType } from "../scoring/types";
import { clearStore, readAll, writeAll } from "../storage/db";
import type { Settings } from "../storage/settings";
import { createLearnedScorer } from "./learn";
import type { PastSession, Play } from "./types";

export interface History {
  plays: Play[];
  sessions: PastSession[]; // oldest first
}

export const EMPTY_HISTORY: History = { plays: [], sessions: [] };

export async function loadHistory(): Promise<History> {
  const [plays, sessions] = await Promise.all([readAll<Play>("plays"), readAll<PastSession>("sessions")]);
  return {
    plays: plays.sort((a, b) => a.date - b.date),
    sessions: sessions.sort((a, b) => a.date - b.date),
  };
}

export const savePlays = (plays: Play[]) => writeAll("plays", plays);
export const savePastSession = (session: PastSession) => writeAll("sessions", [session]);

export async function clearHistory(): Promise<void> {
  await Promise.all([clearStore("plays"), clearStore("sessions")]);
}

// 25% test songs in the first session of a work type, easing down to 10% by the tenth.
export function testRate(sessions: PastSession[], type: WorkType): number {
  const done = sessions.filter((session) => session.type === type && session.counts).length;
  const progress = Math.min(1, done / (TEST_SONGS.endAtSession - 1));
  return TEST_SONGS.startRate + (TEST_SONGS.endRate - TEST_SONGS.startRate) * progress;
}

// Gathers what the picker needs from settings and history.
export function createPickerMemory(plan: SessionPlan, history: History, settings: Settings, now: number): PickerMemory {
  const recentSessionIds = new Set(history.sessions.slice(-RECENT_LISTS).map((session) => session.id));
  const heard = history.plays.filter((play) => play.type !== null && play.result !== "regenerated");

  const playCounts = new Map<string, number>();
  for (const play of heard) playCounts.set(play.songId, (playCounts.get(play.songId) ?? 0) + 1);

  return {
    recentPlaylistIds: new Set(settings.recentPlaylists.flat()),
    recentlyPlayedIds: new Set(heard.filter((p) => recentSessionIds.has(p.sessionId)).map((p) => p.songId)),
    playCounts,
    testRate: testRate(history.sessions, plan.type),
    learnedScore: createLearnedScorer(history.plays, plan, targetsAt(plan, 0.5, null), settings.cleared, now),
  };
}
