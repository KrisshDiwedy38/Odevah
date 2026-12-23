import { FULL_CONFIDENCE, SHARE, SIGNALS, SIGNAL_HALF_LIFE_MS } from "../config";
import type { Focus, WorkType } from "../scoring/types";
import type { Play } from "./types";

// How a play went, from -1 (hated it) to +1 (loved it). 0 teaches nothing.
export function signalOf(play: Play): number {
  // "Not now" says nothing about the song, and "bored" rests it instead.
  if (play.ignored || play.reason === "not now" || play.reason === "bored") return 0;
  return SIGNALS[play.result];
}

export interface SessionKind {
  type: WorkType;
  focus: Focus;
}

// How much a play from one kind of session says about another.
export function shareWith(play: Play, kind: SessionKind): number {
  if (play.type === null) return SHARE.headStart;
  if (play.type !== kind.type) return SHARE.otherType;
  return play.focus === kind.focus ? SHARE.sameFocus : SHARE.otherFocus;
}

export function fade(play: Play, now: number): number {
  return 0.5 ** ((now - play.date) / SIGNAL_HALF_LIFE_MS);
}

// Adds up signals for one thing: an artist, a song, or one side of a trait.
export class Evidence {
  private total = 0;
  private weight = 0;
  private sessions = new Set<string>();
  plays = 0;

  add(play: Play, now: number): void {
    const signal = signalOf(play);
    if (signal === 0) return;
    // A regenerated list is a very faint hint. It counts as a small piece of
    // evidence, not a full one, so it can't water down real skips and finishes.
    const isFaint = play.result === "regenerated";
    const size = isFaint ? Math.abs(signal) : 1;
    const weight = fade(play, now) * size;
    this.total += (signal / size) * weight;
    this.weight += weight;
    if (!isFaint) {
      this.plays++;
      // Head start answers don't belong to a session, so waiting for 3 of them would make no sense.
      this.sessions.add(play.type === null ? play.id : play.sessionId);
    }
  }

  get isEmpty(): boolean {
    return this.weight === 0;
  }

  // Average signal, -1 to 1.
  get average(): number {
    return this.weight > 0 ? this.total / this.weight : 0;
  }

  get sessionIds(): Set<string> {
    return this.sessions;
  }

  get songWeight(): number {
    return this.weight;
  }

  get confidence(): number {
    return confidence(this.weight, this.sessions.size);
  }
}

// Splits plays by how much they say about this kind of session, closest first.
export function groupByShare(plays: Play[], shareOf: (play: Play) => number): { share: number; plays: Play[] }[] {
  const groups = new Map<number, Play[]>();
  for (const play of plays) {
    const share = shareOf(play);
    const group = groups.get(share);
    if (group) group.push(play);
    else groups.set(share, [play]);
  }
  return [...groups].map(([share, group]) => ({ share, plays: group })).sort((a, b) => b.share - a.share);
}

export interface Opinion {
  share: number;
  value: number; // -1 to 1
  confidence: number;
}

// Combines opinions, closest first. Each one only fills in what the ones before
// it weren't sure about, and never counts for more than its share. So Coding can
// nudge a new work type a little, but can't take it over however much is played.
export function blend(opinions: Opinion[]): number {
  let result = 0;
  let unsure = 1;
  for (const { share, value, confidence } of opinions) {
    result += unsure * share * value * confidence;
    unsure *= 1 - confidence;
  }
  return result;
}

// Starts small and reaches 1 at 10 songs over 3 sessions.
export function confidence(songs: number, sessions: number): number {
  return Math.min(1, songs / FULL_CONFIDENCE.songs) * Math.min(1, sessions / FULL_CONFIDENCE.sessions);
}
