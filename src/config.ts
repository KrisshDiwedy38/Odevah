// Every tunable number for the song pool. These are starting guesses, so they
// live in one place where they're easy to change.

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

// Below this share of songs with data, playlists are likely to be poor.
export const LOW_COVERAGE = 0.6;
