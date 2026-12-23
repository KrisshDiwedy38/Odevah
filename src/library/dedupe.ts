import type { Track } from "../api/spotify";
import { DUPLICATE_LENGTH_TOLERANCE_MS } from "../config";

function normalize(text: string): string {
  return text.trim().toLowerCase().replace(/\s+/g, " ");
}

// Collects unique songs. The first copy added wins, so add Liked Songs before
// playlists to keep the Liked copy. Remixes and live versions survive because
// they have their own ISRC and a different title.
export class UniqueSongs {
  readonly songs: Track[] = [];
  duplicates = 0;
  private ids = new Set<string>();
  private isrcs = new Set<string>();
  private lengthsByTitle = new Map<string, number[]>();

  add(track: Track): void {
    const isrc = track.isrc?.toUpperCase();
    const titleKey = `${normalize(track.name)}|${normalize(track.artists)}`;
    const lengths = this.lengthsByTitle.get(titleKey) ?? [];

    const isDuplicate =
      this.ids.has(track.id) ||
      (isrc !== undefined && this.isrcs.has(isrc)) ||
      lengths.some((ms) => Math.abs(ms - track.durationMs) <= DUPLICATE_LENGTH_TOLERANCE_MS);
    if (isDuplicate) {
      this.duplicates++;
      return;
    }

    this.songs.push(track);
    this.ids.add(track.id);
    if (isrc) this.isrcs.add(isrc);
    this.lengthsByTitle.set(titleKey, [...lengths, track.durationMs]);
  }
}
