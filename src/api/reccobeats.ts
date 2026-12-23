// ReccoBeats is a free replacement for Spotify's deprecated Audio Features
// endpoint, with no API key. The batch endpoint accepts Spotify track IDs
// directly. Its docs don't describe the parameters, so this is based on live
// responses: at most 40 IDs, and songs it doesn't have are left out of a
// normal 200 response.
// https://reccobeats.com/docs/apis/get-audio-features

import { FEATURE_BATCH_SIZE, FEATURE_BATCHES_AT_ONCE } from "../config";
import { fetchWithRetry } from "./retry";

// Any value can be null, because a song is kept even if some of its data is missing.
export interface AudioFeatures {
  tempo: number | null;
  energy: number | null;
  danceability: number | null;
  valence: number | null;
  speechiness: number | null;
  instrumentalness: number | null;
}

export interface BatchResult {
  found: Map<string, AudioFeatures>; // keyed by Spotify ID
  notFound: string[]; // the request worked, but ReccoBeats doesn't have these
  failed: string[]; // the request never worked, so we don't know either way
}

function spotifyIdFromHref(href: unknown): string | null {
  if (typeof href !== "string") return null;
  return href.match(/track\/([A-Za-z0-9]+)/)?.[1] ?? null;
}

function numberOrNull(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function toFeatures(entry: Record<string, unknown>): AudioFeatures {
  const tempo = numberOrNull(entry.tempo);
  return {
    tempo: tempo && tempo > 0 ? tempo : null, // 0 BPM isn't a real tempo
    energy: numberOrNull(entry.energy),
    danceability: numberOrNull(entry.danceability),
    valence: numberOrNull(entry.valence),
    speechiness: numberOrNull(entry.speechiness),
    instrumentalness: numberOrNull(entry.instrumentalness),
  };
}

async function fetchBatch(spotifyIds: string[], signal: AbortSignal): Promise<BatchResult> {
  try {
    const url = `https://api.reccobeats.com/v1/audio-features?ids=${spotifyIds.join(",")}`;
    const res = await fetchWithRetry(url, { signal });
    if (!res.ok) throw new Error(`ReccoBeats API error: ${res.status}`);
    const data = (await res.json()) as { content: Record<string, unknown>[] };

    // Match on the Spotify ID inside each result, never on position: missing
    // songs are left out, which shifts everything after them.
    const found = new Map<string, AudioFeatures>();
    for (const entry of data.content) {
      const spotifyId = spotifyIdFromHref(entry.href);
      if (spotifyId) found.set(spotifyId, toFeatures(entry));
    }
    return { found, notFound: spotifyIds.filter((id) => !found.has(id)), failed: [] };
  } catch (err) {
    if (signal.aborted) throw err;
    console.warn("ReccoBeats batch failed, will retry on the next load:", err);
    return { found: new Map(), notFound: [], failed: spotifyIds };
  }
}

// Looks songs up in batches and hands each result to `onBatch` as it arrives,
// so progress can be shown and saved along the way.
export async function lookUpFeatures(
  spotifyIds: string[],
  onBatch: (result: BatchResult) => Promise<void>,
  signal: AbortSignal,
): Promise<void> {
  const batches: string[][] = [];
  for (let i = 0; i < spotifyIds.length; i += FEATURE_BATCH_SIZE) {
    batches.push(spotifyIds.slice(i, i + FEATURE_BATCH_SIZE));
  }

  // Each worker takes the next waiting batch until there are none left.
  async function worker() {
    while (batches.length > 0) {
      const batch = batches.shift()!;
      await onBatch(await fetchBatch(batch, signal));
    }
  }
  await Promise.all(Array.from({ length: FEATURE_BATCHES_AT_ONCE }, worker));
}
