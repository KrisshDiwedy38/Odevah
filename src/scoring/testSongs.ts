import type { ScorableSong, SongValues } from "./types";

// Shared by the tests. A repeatable random number generator, so a failure happens every time.
export function seededRandom(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state * 16807) % 2147483647;
    return state / 2147483647;
  };
}

export function makeSong(id: string, values: Partial<SongValues> = {}, artists = `Artist ${id}`): ScorableSong {
  return {
    id,
    name: `Song ${id}`,
    artists,
    durationMs: 200_000,
    values: { energy: 50, bpm: 110, dance: 50, vocals: 20, mood: 50, ...values },
  };
}

// A library with every kind of song in it.
export function makeLibrary(size: number, seed = 1): ScorableSong[] {
  const random = seededRandom(seed);
  const between = (low: number, high: number) => low + (high - low) * random();
  return Array.from({ length: size }, (_, i) =>
    makeSong(
      `s${i}`,
      {
        energy: between(5, 98),
        bpm: between(65, 170),
        dance: between(10, 95),
        vocals: between(0, 100),
        mood: between(5, 95),
      },
      `Artist ${i % 100}`,
    ),
  );
}
