import type { AudioFeatures } from "../api/reccobeats";
import { NOT_FOUND_RETRY_MS } from "../config";

// Remembers ReccoBeats results between visits. IndexedDB rather than
// localStorage because thousands of songs would crowd localStorage's ~5 MB.
// Failed lookups are never saved, which is what makes them retry next load.
export interface CachedLookup {
  id: string; // Spotify ID
  features: AudioFeatures | null; // null means ReccoBeats doesn't have it
  checkedAt: number;
}

const DB_NAME = "odevah";
const STORE = "features";

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE, { keyPath: "id" });
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

export async function readCache(): Promise<Map<string, CachedLookup>> {
  const db = await openDb();
  try {
    const rows = await new Promise<CachedLookup[]>((resolve, reject) => {
      const request = db.transaction(STORE).objectStore(STORE).getAll();
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    return new Map(rows.map((row) => [row.id, row]));
  } finally {
    db.close();
  }
}

export async function writeCache(rows: CachedLookup[]): Promise<void> {
  if (rows.length === 0) return;
  const db = await openDb();
  try {
    await new Promise<void>((resolve, reject) => {
      const transaction = db.transaction(STORE, "readwrite");
      for (const row of rows) transaction.objectStore(STORE).put(row);
      transaction.oncomplete = () => resolve();
      transaction.onerror = () => reject(transaction.error);
      transaction.onabort = () => reject(transaction.error);
    });
  } finally {
    db.close();
  }
}

// Found songs are kept for good. Not-found songs expire, in case ReccoBeats has added them since.
export function isFresh(row: CachedLookup, now: number): boolean {
  return row.features !== null || now - row.checkedAt < NOT_FOUND_RETRY_MS;
}
