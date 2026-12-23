import { fetchWithRetry } from "./retry";

export interface Track {
  id: string;
  name: string;
  artists: string;
  durationMs: number;
  isrc: string | null; // identifies a recording, even across different Spotify IDs
}

export interface Playlist {
  id: string;
  name: string;
  trackCount: number | null;
  canRead: boolean;
}

export class SpotifyApiError extends Error {
  status: number;

  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

async function spotifyGet(path: string, accessToken: string, signal: AbortSignal) {
  const res = await fetchWithRetry(`https://api.spotify.com/v1${path}`, {
    headers: { Authorization: `Bearer ${accessToken}` },
    signal,
  });
  if (!res.ok) throw new SpotifyApiError(`Spotify API error on ${path}: ${res.status}`, res.status);
  return res.json();
}

async function spotifyWrite(method: "PUT" | "POST", path: string, accessToken: string, body?: unknown) {
  const res = await fetch(`https://api.spotify.com/v1${path}`, {
    method,
    headers: { Authorization: `Bearer ${accessToken}`, "Content-Type": "application/json" },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!res.ok && res.status !== 204) throw new SpotifyApiError(`Spotify API error on ${path}: ${res.status}`, res.status);
}

interface RawTrack {
  id: string | null;
  name: string;
  artists: { name: string }[];
  duration_ms: number;
  type?: string;
  is_local?: boolean;
  external_ids?: { isrc?: string };
}

// Spotify renamed `track` to `item` in February 2026. The old name can still show up, so read both.
interface RawEntry {
  is_local?: boolean;
  item?: RawTrack | null;
  track?: RawTrack | null;
}

// Returns null for anything that isn't a playable song: local files, podcast
// episodes, and entries Spotify has emptied because the song is unavailable.
function toTrack(entry: RawEntry | null): Track | null {
  const raw = entry?.item ?? entry?.track;
  if (!raw?.id || entry?.is_local || raw.is_local) return null;
  if (raw.type && raw.type !== "track") return null;
  return {
    id: raw.id,
    name: raw.name,
    artists: raw.artists.map((a) => a.name).join(", "),
    durationMs: raw.duration_ms,
    isrc: raw.external_ids?.isrc ?? null,
  };
}

// Yields one page of results at a time, so a caller can stop early once it has enough.
async function* fetchPages(path: string, pageSize: number, accessToken: string, signal: AbortSignal) {
  for (let offset = 0; ; offset += pageSize) {
    const data = await spotifyGet(`${path}?limit=${pageSize}&offset=${offset}`, accessToken, signal);
    yield data.items as unknown[];
    if (!data.next) return;
  }
}

async function* toTrackPages(pages: AsyncGenerator<unknown[]>): AsyncGenerator<Track[]> {
  for await (const entries of pages) {
    yield (entries as (RawEntry | null)[]).map(toTrack).filter((track) => track !== null);
  }
}

// 50 and 100 are Spotify's largest page sizes for these two endpoints.
export function fetchSavedTracks(accessToken: string, signal: AbortSignal): AsyncGenerator<Track[]> {
  return toTrackPages(fetchPages("/me/tracks", 50, accessToken, signal));
}

export function fetchPlaylistTracks(
  playlistId: string,
  accessToken: string,
  signal: AbortSignal,
): AsyncGenerator<Track[]> {
  return toTrackPages(fetchPages(`/playlists/${playlistId}/items`, 100, accessToken, signal));
}

interface RawPlaylist {
  id: string;
  name: string;
  owner?: { id: string };
  items?: { total: number };
  tracks?: { total: number }; // older name for `items`
}

export async function fetchPlaylists(accessToken: string, signal: AbortSignal): Promise<Playlist[]> {
  const me = await spotifyGet("/me", accessToken, signal);
  const playlists: Playlist[] = [];

  for await (const page of fetchPages("/me/playlists", 50, accessToken, signal)) {
    // Spotify leaves null gaps where a playlist has become unavailable.
    for (const raw of page as (RawPlaylist | null)[]) {
      if (!raw) continue;
      playlists.push({
        id: raw.id,
        name: raw.name,
        trackCount: raw.items?.total ?? raw.tracks?.total ?? null,
        // Spotify only shares the songs of playlists the user owns.
        canRead: raw.owner?.id === me.id,
      });
    }
  }

  return playlists;
}

// The device_id here comes from the Web Playback SDK player created in this
// tab (src/session/useSpotifyPlayer.ts), not from polling /me/player/devices.
export async function playTracks(accessToken: string, deviceId: string, trackIds: string[]): Promise<void> {
  await spotifyWrite("PUT", `/me/player/play?device_id=${deviceId}`, accessToken, {
    uris: trackIds.map((id) => `spotify:track:${id}`),
  });
}

export async function pausePlayback(accessToken: string, deviceId: string): Promise<void> {
  await spotifyWrite("PUT", `/me/player/pause?device_id=${deviceId}`, accessToken);
}

export async function queueTrack(accessToken: string, deviceId: string, trackId: string): Promise<void> {
  await spotifyWrite("POST", `/me/player/queue?uri=spotify:track:${trackId}&device_id=${deviceId}`, accessToken);
}
