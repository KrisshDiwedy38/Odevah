// The app's IndexedDB: song data, plays and past sessions. IndexedDB rather
// than localStorage because thousands of songs would crowd localStorage's ~5 MB.
const DB_NAME = "odevah";
const VERSION = 2; // 1 only had song data
const STORES = ["features", "plays", "sessions"] as const;
export type StoreName = (typeof STORES)[number];

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, VERSION);
    request.onupgradeneeded = () => {
      for (const store of STORES) {
        if (!request.result.objectStoreNames.contains(store)) request.result.createObjectStore(store, { keyPath: "id" });
      }
    };
    request.onsuccess = () => {
      // Lets another tab with a newer version of the app upgrade.
      request.result.onversionchange = () => request.result.close();
      resolve(request.result);
    };
    request.onerror = () => reject(request.error);
  });
}

// Runs one transaction and closes the connection, whatever happens.
async function run<T>(
  store: StoreName,
  mode: IDBTransactionMode,
  work: (store: IDBObjectStore) => IDBRequest<T> | void,
): Promise<T | undefined> {
  const db = await openDb();
  try {
    return await new Promise((resolve, reject) => {
      const transaction = db.transaction(store, mode);
      const request = work(transaction.objectStore(store));
      transaction.oncomplete = () => resolve(request?.result);
      transaction.onerror = () => reject(transaction.error);
      transaction.onabort = () => reject(transaction.error);
    });
  } finally {
    db.close();
  }
}

export async function readAll<T>(store: StoreName): Promise<T[]> {
  return ((await run(store, "readonly", (s) => s.getAll())) ?? []) as T[];
}

export async function writeAll<T extends { id: string }>(store: StoreName, rows: T[]): Promise<void> {
  if (rows.length === 0) return;
  await run(store, "readwrite", (s) => {
    for (const row of rows) s.put(row);
  });
}

export async function clearStore(store: StoreName): Promise<void> {
  await run(store, "readwrite", (s) => s.clear());
}
