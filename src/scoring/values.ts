import type { AudioFeatures } from "../api/reccobeats";
import { DOUBLE_BPM, HALVE_BPM } from "../config";
import type { LibrarySong } from "../library/loadLibrary";
import type { ScorableSong, SongValues } from "./types";

const toPercent = (value: number | null) => (value === null ? null : value * 100);

// Turns ReccoBeats' 0 to 1 numbers into the values songs are scored on.
export function toSongValues(features: AudioFeatures): SongValues {
  const energy = toPercent(features.energy);

  let bpm = features.tempo;
  if (bpm !== null && energy !== null) {
    if (bpm < DOUBLE_BPM.below && energy > DOUBLE_BPM.energyOver) bpm *= 2;
    else if (bpm > HALVE_BPM.above && energy < HALVE_BPM.energyUnder) bpm /= 2;
  }

  // Singing shows up as low instrumentalness, rapping and talking as speechiness.
  const vocalSigns = [
    features.instrumentalness === null ? null : 100 - features.instrumentalness * 100,
    toPercent(features.speechiness),
  ].filter((value) => value !== null);

  return {
    energy,
    bpm,
    dance: toPercent(features.danceability),
    vocals: vocalSigns.length > 0 ? Math.max(...vocalSigns) : null,
    mood: toPercent(features.valence),
  };
}

// Songs with no data at all can't be scored, so they're left out.
export function toScorableSongs(songs: LibrarySong[]): ScorableSong[] {
  return songs.flatMap(({ id, name, artists, durationMs, coverUrl, largeCoverUrl, features }) => {
    if (!features) return [];
    const values = toSongValues(features);
    if (Object.values(values).every((value) => value === null)) return [];
    return [{ id, name, artists, durationMs, coverUrl, largeCoverUrl, values }];
  });
}
