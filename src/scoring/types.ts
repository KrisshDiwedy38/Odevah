export const WORK_TYPES = ["Coding", "Study", "Creative", "Background"] as const;
export type WorkType = (typeof WORK_TYPES)[number];

export const FOCUSES = ["Deep", "Normal", "Light"] as const;
export type Focus = (typeof FOCUSES)[number];

// The five things a song is judged on, in the order the sliders show them.
export const TRAITS = ["energy", "bpm", "dance", "vocals", "mood"] as const;
export type Trait = (typeof TRAITS)[number];

export type PerTrait<T> = Record<Trait, T>;

// Everything is 0 to 100 except BPM. Null means ReccoBeats didn't have it.
export type SongValues = PerTrait<number | null>;

export interface ScorableSong {
  id: string;
  name: string;
  artists: string;
  durationMs: number;
  coverUrl?: string;
  largeCoverUrl?: string;
  values: SongValues;
}

// Temporary changes for one session, from skip reasons or "livelier/calmer".
export interface SessionTweak {
  energy: number;
  vocals: number;
}

export interface PlannedSong extends ScorableSong {
  point: number; // where in the session it starts, 0 to 1
  targets: PerTrait<number>;
  startingScore: number;
  learnedScore: number;
  isTest: boolean;
  reason: string;
}
