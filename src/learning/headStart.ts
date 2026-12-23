import type { ScorableSong } from "../scoring/types";
import type { Play } from "./types";

// Picks songs spread across the library's whole range of energy: sort by
// energy, cut into equal groups, and take one at random from each.
export function pickVariedSongs(songs: ScorableSong[], count: number, random = Math.random): ScorableSong[] {
  const sorted = songs.filter((song) => song.values.energy !== null).sort((a, b) => a.values.energy! - b.values.energy!);
  const groups = Math.min(count, sorted.length);
  const picked = Array.from({ length: groups }, (_, i) => {
    const start = Math.floor((i * sorted.length) / groups);
    const end = Math.floor(((i + 1) * sorted.length) / groups);
    return sorted[start + Math.floor(random() * (end - start))];
  });
  // Mixed up, so it doesn't go from quietest to loudest.
  return picked
    .map((song) => ({ song, order: random() }))
    .sort((a, b) => a.order - b.order)
    .map(({ song }) => song);
}

export function headStartPlay(song: ScorableSong, wouldWork: boolean, now: number): Play {
  return {
    id: crypto.randomUUID(),
    sessionId: "head start",
    songId: song.id,
    name: song.name,
    artists: song.artists,
    values: song.values,
    targets: null,
    type: null,
    focus: null,
    point: 0,
    startingScore: 0,
    learnedScore: 0,
    listenedMs: 0,
    result: wouldWork ? "head start yes" : "head start no",
    reason: null,
    ignored: false,
    isTest: false,
    date: now,
  };
}
