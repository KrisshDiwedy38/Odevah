import type { AudioFeatures } from "../api/reccobeats";
import { NOT_FOUND_RETRY_MS } from "../config";
import { readAll, writeAll } from "../storage/db";

// Remembers ReccoBeats results between visits. Failed lookups are never saved,
// which is what makes them retry on the next load.
export interface CachedLookup {
  id: string; // Spotify ID
  features: AudioFeatures | null; // null means ReccoBeats doesn't have it
  checkedAt: number;
}

export async function readCache(): Promise<Map<string, CachedLookup>> {
  const rows = await readAll<CachedLookup>("features");
  return new Map(rows.map((row) => [row.id, row]));
}

export async function writeCache(rows: CachedLookup[]): Promise<void> {
  await writeAll("features", rows);
}

// Found songs are kept for good. Not-found songs expire, in case ReccoBeats has added them since.
export function isFresh(row: CachedLookup, now: number): boolean {
  return row.features !== null || now - row.checkedAt < NOT_FOUND_RETRY_MS;
}
