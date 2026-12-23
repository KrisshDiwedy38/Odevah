import type { Focus, PerTrait, SongValues, WorkType } from "../scoring/types";

export type PlayResult =
  | "skipped early"
  | "skipped"
  | "finished"
  | "replayed"
  | "regenerated"
  | "cancelled"
  | "head start yes"
  | "head start no";

export type SkipReason = "too loud" | "lyrics" | "bored" | "not now";

// One song, one time. Head start answers have no session around them, so those fields are null.
export interface Play {
  id: string;
  sessionId: string;
  songId: string;
  name: string;
  artists: string;
  values: SongValues;
  targets: PerTrait<number> | null;
  type: WorkType | null;
  focus: Focus | null;
  point: number;
  startingScore: number;
  learnedScore: number;
  listenedMs: number;
  result: PlayResult;
  reason: SkipReason | null;
  ignored: boolean; // one of the 3 skips behind "Not feeling this?"
  isTest: boolean;
  date: number;
}

export interface PastSession {
  id: string;
  type: WorkType;
  focus: Focus;
  date: number;
  playedMs: number;
  songs: number;
  skips: number;
  counts: boolean; // enough of it was played to count towards "by session 10"
}

// When something was undone or its slider was moved. Anything older no longer counts.
export type Cleared = Record<string, number>;
