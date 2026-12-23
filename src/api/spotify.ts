import { fetchWithRetry } from "./retry";

// Either a token, or a function that gets a fresh one. Long jobs pass the
// function so a token that expires halfway through doesn't stop them.
export type TokenSource = string | (() => Promise<string>);

export interface Track {
  id: string;
  name: string;
  artists: string;
  durationMs: number;
  isrc: string | null; // identifies a recording, even across different Spotify IDs
  coverUrl?: string; // about 300px
  largeCoverUrl?: string; // about 640px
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

async function authHeader(token: TokenSource): Promise<string> {
  return `Bearer ${typeof token === "string" ? token : await token()}`;
}

async function spotifyGet(path: string, token: TokenSource, signal?: AbortSignal) {
  const res = await fetchWithRetry(`https://api.spotify.com/v1${path}`, {
    headers: { Authorization: await authHeader(token) },
    signal,
  });
  if (!res.ok) throw new SpotifyApiError(`Spotify API error on ${path}: ${res.status}`, res.status);
  return res.json();
}

async function spotifyWrite(method: "PUT" | "POST", path: string, token: TokenSource, body?: unknown) {
  const res = await fetch(`https://api.spotify.com/v1${path}`, {
    method,
    headers: { Authorization: await authHeader(token), "Content-Type": "application/json" },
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
  album?: { images?: { url: string }[] }; // largest first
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
  const covers = raw.album?.images ?? [];
  return {
    id: raw.id,
    name: raw.name,
    artists: raw.artists.map((a) => a.name).join(", "),
    durationMs: raw.duration_ms,
    isrc: raw.external_ids?.isrc ?? null,
    coverUrl: (covers[1] ?? covers[0])?.url,
    largeCoverUrl: covers[0]?.url,
  };
}

// Yields one page of results at a time, so a caller can stop early once it has enough.
async function* fetchPages(path: string, pageSize: number, token: TokenSource, signal: AbortSignal) {
  for (let offset = 0; ; offset += pageSize) {
    const data = await spotifyGet(`${path}?limit=${pageSize}&offset=${offset}`, token, signal);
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
export function fetchSavedTracks(token: TokenSource, signal: AbortSignal): AsyncGenerator<Track[]> {
  return toTrackPages(fetchPages("/me/tracks", 50, token, signal));
}

export async function fetchSavedTrackCount(token: TokenSource, signal: AbortSignal): Promise<number | null> {
  const data = await spotifyGet("/me/tracks?limit=1&offset=0", token, signal);
  return data.total ?? null;
}

// Also a check that this account is allowed to use the app at all.
export async function fetchUserId(token: TokenSource, signal?: AbortSignal): Promise<string> {
  return (await spotifyGet("/me", token, signal)).id;
}

export function fetchPlaylistTracks(
  playlistId: string,
  token: TokenSource,
  signal: AbortSignal,
): AsyncGenerator<Track[]> {
  return toTrackPages(fetchPages(`/playlists/${playlistId}/items`, 100, token, signal));
}

interface RawPlaylist {
  id: string;
  name: string;
  owner?: { id: string };
  items?: { total: number };
  tracks?: { total: number }; // older name for `items`
}

export async function fetchPlaylists(token: TokenSource, signal: AbortSignal): Promise<Playlist[]> {
  const userId = await fetchUserId(token, signal);
  const playlists: Playlist[] = [];

  for await (const page of fetchPages("/me/playlists", 50, token, signal)) {
    // Spotify leaves null gaps where a playlist has become unavailable.
    for (const raw of page as (RawPlaylist | null)[]) {
      if (!raw) continue;
      playlists.push({
        id: raw.id,
        name: raw.name,
        trackCount: raw.items?.total ?? raw.tracks?.total ?? null,
        // Spotify only shares the songs of playlists the user owns.
        canRead: raw.owner?.id === userId,
      });
    }
  }

  return playlists;
}

// The device_id here comes from the Web Playback SDK player created in this
// tab (src/session/player.ts), not from polling /me/player/devices.
export async function playTrack(
  token: TokenSource,
  deviceId: string,
  trackId: string,
  positionMs: number,
): Promise<void> {
  await spotifyWrite("PUT", `/me/player/play?device_id=${deviceId}`, token, {
    uris: [`spotify:track:${trackId}`],
    position_ms: Math.round(positionMs),
  });
}

export async function queueTrack(token: TokenSource, deviceId: string, trackId: string): Promise<void> {
  await spotifyWrite("POST", `/me/player/queue?uri=spotify:track:${trackId}&device_id=${deviceId}`, token);
}

export function spotifyLink(trackId: string): string {
  return `https://open.spotify.com/track/${trackId}`;
}
