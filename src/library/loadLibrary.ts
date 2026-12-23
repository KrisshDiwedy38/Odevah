import { lookUpFeatures, type AudioFeatures } from "../api/reccobeats";
import {
  fetchPlaylists,
  fetchPlaylistTracks,
  fetchSavedTracks,
  SpotifyApiError,
  type Playlist,
  type Track,
} from "../api/spotify";
import { MAX_SONGS } from "../config";
import { UniqueSongs } from "./dedupe";
import { isFresh, readCache, writeCache, type CachedLookup } from "./featureCache";

export interface LibrarySong extends Track {
  features: AudioFeatures | null;
}

export interface LibraryCounts {
  total: number;
  withData: number;
  notFound: number;
  failed: number;
}

export interface Library {
  stage: "loading songs" | "looking up" | "done";
  playlists: Playlist[];
  songs: LibrarySong[];
  counts: LibraryCounts;
}

// What Spotify already sent us, kept in memory so ticking a playlist on or off
// doesn't download everything again.
export interface SpotifyCopy {
  playlists: Playlist[] | null;
  tracks: Map<string, Track[]>; // keyed by playlist ID, or LIKED_SONGS
}

const LIKED_SONGS = "liked";

export function emptySpotifyCopy(): SpotifyCopy {
  return { playlists: null, tracks: new Map() };
}

// Adds one source's songs to the pool, stopping early once the pool is full.
async function addSource(
  key: string,
  fetchPages: () => AsyncGenerator<Track[]>,
  pool: UniqueSongs,
  copy: SpotifyCopy,
): Promise<void> {
  const addAll = (tracks: Track[]) => {
    for (const track of tracks) {
      if (pool.songs.length >= MAX_SONGS) return;
      pool.add(track);
    }
  };

  const saved = copy.tracks.get(key);
  if (saved) {
    addAll(saved);
    return;
  }

  const downloaded: Track[] = [];
  for await (const page of fetchPages()) {
    downloaded.push(...page);
    addAll(page);
    // Only part of this source was downloaded, so don't keep it as the full copy.
    if (pool.songs.length >= MAX_SONGS) return;
  }
  copy.tracks.set(key, downloaded);
}

// A broken cache (for example in a private window) should only cost speed, not the whole library.
async function readCacheSafely(): Promise<Map<string, CachedLookup>> {
  return readCache().catch((err) => {
    console.warn("Couldn't read saved song data:", err);
    return new Map();
  });
}

async function writeCacheSafely(rows: CachedLookup[]): Promise<void> {
  await writeCache(rows).catch((err) => console.warn("Couldn't save song data:", err));
}

// Loads the song pool in order: playlists, songs, saved data, then ReccoBeats
// for whatever is left. Calls `onUpdate` with the latest state as it goes.
export async function loadLibrary(
  accessToken: string,
  untickedIds: Set<string>,
  copy: SpotifyCopy,
  onUpdate: (library: Library) => void,
  signal: AbortSignal,
): Promise<void> {
  const pool = new UniqueSongs();
  const features = new Map<string, AudioFeatures>();
  const notFound = new Set<string>();
  const failed = new Set<string>();

  const report = (stage: Library["stage"]) => {
    if (signal.aborted) return;
    const songs = pool.songs.map((song) => ({ ...song, features: features.get(song.id) ?? null }));
    onUpdate({
      stage,
      playlists: copy.playlists ?? [],
      songs,
      counts: { total: songs.length, withData: features.size, notFound: notFound.size, failed: failed.size },
    });
  };

  copy.playlists ??= await fetchPlaylists(accessToken, signal);
  report("loading songs");

  // Liked Songs go first so their copy wins when a playlist has the same song.
  await addSource(LIKED_SONGS, () => fetchSavedTracks(accessToken, signal), pool, copy);
  report("loading songs");

  for (const playlist of copy.playlists) {
    if (pool.songs.length >= MAX_SONGS) break;
    if (!playlist.canRead || untickedIds.has(playlist.id)) continue;
    try {
      await addSource(playlist.id, () => fetchPlaylistTracks(playlist.id, accessToken, signal), pool, copy);
    } catch (err) {
      // One playlist Spotify won't share shouldn't stop the rest from loading.
      const isBlocked = err instanceof SpotifyApiError && (err.status === 403 || err.status === 404);
      if (!isBlocked) throw err;
      copy.playlists = copy.playlists.map((p) => (p.id === playlist.id ? { ...p, canRead: false } : p));
    }
    report("loading songs");
  }

  const cached = await readCacheSafely();
  const now = Date.now();
  const toLookUp: string[] = [];
  for (const { id } of pool.songs) {
    const row = cached.get(id);
    if (!row || !isFresh(row, now)) toLookUp.push(id);
    else if (row.features) features.set(id, row.features);
    else notFound.add(id);
  }
  report("looking up");

  await lookUpFeatures(
    toLookUp,
    async (result) => {
      const checkedAt = Date.now();
      const rows: CachedLookup[] = [];
      for (const [id, values] of result.found) {
        features.set(id, values);
        rows.push({ id, features: values, checkedAt });
      }
      for (const id of result.notFound) {
        notFound.add(id);
        rows.push({ id, features: null, checkedAt });
      }
      for (const id of result.failed) failed.add(id);
      report("looking up");
      await writeCacheSafely(rows);
    },
    signal,
  );
  report("done");
}
