import type { PlayResult } from "./learning/types";
import type { PerTrait, WorkType } from "./scoring/types";

// Every tunable number in the app. These are starting guesses, so they live in
// one place where they're easy to change.

// ---- Song pool ----

export const MAX_SONGS = 5000;

// Two copies of a song can differ slightly in length and still be the same recording.
export const DUPLICATE_LENGTH_TOLERANCE_MS = 2000;

// ReccoBeats rejects requests with more than 40 IDs.
export const FEATURE_BATCH_SIZE = 40;
export const FEATURE_BATCHES_AT_ONCE = 2;

export const RETRY_WAITS_MS = [1000, 2000, 4000, 8000];
// Each wait gets up to this much extra at random, so parallel requests don't all retry together.
export const RETRY_JITTER = 0.5;
// If a service asks for a longer wait than this, give up for now instead of leaving the app hanging.
export const LONGEST_RETRY_AFTER_MS = 60_000;

export const NOT_FOUND_RETRY_MS = 30 * 24 * 60 * 60 * 1000;

// ---- Scoring ----

type Curve = [point: number, value: number][];

// Energy and BPM through a session in Normal focus, with straight lines between points.
export const CURVES: Record<WorkType, { energy: Curve; bpm: Curve }> = {
  Coding: {
    energy: [[0, 45], [0.2, 45], [0.5, 56], [0.8, 65], [1, 35]],
    bpm: [[0, 100], [0.2, 100], [0.5, 112], [0.8, 125], [1, 90]],
  },
  Study: {
    energy: [[0, 30], [0.2, 30], [0.5, 32], [0.8, 32], [1, 25]],
    bpm: [[0, 80], [0.2, 80], [0.5, 85], [0.8, 85], [1, 72]],
  },
  Creative: {
    energy: [[0, 70], [0.2, 85], [0.4, 72], [0.6, 88], [0.8, 74], [1, 70]],
    bpm: [[0, 112], [0.2, 125], [0.4, 115], [0.6, 130], [0.8, 116], [1, 110]],
  },
  Background: { energy: [[0, 70], [1, 70]], bpm: [[0, 115], [1, 115]] },
};

// Where the sliders start. Energy and speed stand for the whole curve: moving
// one up by 10 lifts every point by 10. Danceability 0 means it isn't judged.
export const DEFAULT_LEVELS: Record<WorkType, PerTrait<number>> = {
  Coding: { energy: 55, bpm: 112, dance: 0, vocals: 25, mood: 50 },
  Study: { energy: 30, bpm: 80, dance: 0, vocals: 10, mood: 40 },
  Creative: { energy: 78, bpm: 120, dance: 75, vocals: 80, mood: 75 },
  Background: { energy: 70, bpm: 115, dance: 65, vocals: 80, mood: 65 },
};
export const BPM_SLIDER = { min: 60, max: 160 };

// Points out of 100 for each trait.
export const WEIGHTS: Record<WorkType, PerTrait<number>> = {
  Coding: { bpm: 35, energy: 30, dance: 0, vocals: 25, mood: 10 },
  Study: { bpm: 20, energy: 30, dance: 0, vocals: 40, mood: 10 },
  Creative: { bpm: 20, energy: 30, dance: 30, vocals: 5, mood: 15 },
  Background: { bpm: 20, energy: 30, dance: 25, vocals: 5, mood: 20 },
};
// Coding and Study don't judge danceability until it's switched on. It then takes these points from vocals.
export const DANCE_WEIGHT_WHEN_ON = 15;

// How far from the target a trait can be before it earns nothing.
export const ZERO_POINTS_AT: PerTrait<number> = { bpm: 40, energy: 40, dance: 40, vocals: 50, mood: 50 };

export const DEEP = { energy: -15, vocals: -20 };
export const LIGHT = { energy: 20, bpm: 10, vocalsLimit: 80, danceMinimum: 60 };
export const LOWEST_ENERGY_TARGET = 5;

// Spotify counts some slow songs at double speed and some fast ones at half.
export const DOUBLE_BPM = { below: 90, energyOver: 60 };
export const HALVE_BPM = { above: 150, energyUnder: 40 };

export const RECENT_LISTS = 3; // how many past playlists and sessions count as recent
export const PENALTY = { inRecentPlaylist: 30, playedRecently: 20, sameArtist: 15, energyJump: 10 };
export const BIG_ENERGY_JUMP = 25;

export const PICK_FROM_TOP = 5;
export const PICK_WITHIN_POINTS = 10;

// ---- Learning ----

export const EARLY_SKIP_MS = 30_000;
export const FINISHED_AT = 0.9; // share of a song that counts as finishing it
export const SIGNALS: Record<PlayResult, number> = {
  "skipped early": -1,
  skipped: -0.4,
  finished: 0.3,
  replayed: 1,
  regenerated: -0.05,
  cancelled: 0,
  "head start yes": 0.5,
  "head start no": -0.7,
};
export const LEARNED_POINTS = { traits: 12, artist: 6, song: 7 }; // 25 in total
export const FULL_CONFIDENCE = { songs: 10, sessions: 3 };
export const SIGNAL_HALF_LIFE_MS = 60 * 24 * 60 * 60 * 1000;
// How much a result counts towards another kind of session.
export const SHARE = { sameFocus: 1, otherFocus: 0.25, otherType: 0.15, headStart: 0.25 };

export const TEST_SONGS = { startRate: 0.25, endRate: 0.1, endAtSession: 10, onlyBefore: 0.3, withinPoints: 20, maxPlays: 1 };
export const HEAD_START_SONGS = 20;

export const BORED_REST_MS = 30 * 24 * 60 * 60 * 1000;
export const SKIPS_BEFORE_ASKING = 3;
// What "Too loud", "Lyrics" and a step past the last focus change for the rest of a session.
export const TWEAK_STEP = { tooLoud: -10, lyrics: -15, livelier: 15 };
// Ending early still counts as a session if at least this much of it was played.
export const COUNTS_AS_SESSION = 0.5;

// ---- Session ----

export const SESSION_MINUTES = { min: 5, max: 240, needToContinueSetup: 25, extension: 30 };
export const QUEUE_NEXT_BEFORE_END_MS = 15_000;
export const PROMPT_SECONDS = 10;
// A session left closed for longer than this is dropped instead of resumed.
export const RESUME_WITHIN_MS = 12 * 60 * 60 * 1000;
export const REFRESH_TOKEN_EARLY_MS = 60_000;

export const LOADING = { showAfterMs: 500, successMs: 1000, slowAfterMs: 10_000 };
