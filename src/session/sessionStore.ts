import { RESUME_WITHIN_MS } from "../config";
import type { SessionPlan } from "../scoring/targets";
import type { PlannedSong } from "../scoring/types";

// Everything needed to carry on with a session after a reload.
export interface SavedSession {
  id: string;
  plan: SessionPlan;
  plannedMs: number; // the length picked at the start
  totalMs: number; // plannedMs plus any time added later
  elapsedMs: number; // time spent playing, so pausing stops the clock
  songs: PlannedSong[]; // the whole list, including songs already played
  index: number;
  positionMs: number;
  outcomes: Record<number, "played" | "skipped">; // by position in `songs`
  usedIds: string[]; // songs that were in this session at any point
  isReplay: boolean; // the user went back to the current song
  skipsInARow: string[]; // play IDs
  isExtensionDeclined: boolean;
  savedAt: number;
}

const KEY = "odevah_session";

// localStorage, so it survives the tab being closed by accident and not only a reload.
export function saveSession(session: SavedSession): void {
  localStorage.setItem(KEY, JSON.stringify(session));
}

export function loadSession(now = Date.now()): SavedSession | null {
  const raw = localStorage.getItem(KEY);
  if (!raw) return null;
  const session = JSON.parse(raw) as Partial<SavedSession>;
  // Sessions saved by the first version of the app look different and can't be resumed.
  const canResume = session.songs && session.savedAt && now - session.savedAt < RESUME_WITHIN_MS;
  // Sessions saved before plannedMs existed fall back to their full length.
  if (canResume) return { ...session, plannedMs: session.plannedMs ?? session.totalMs } as SavedSession;
  clearSession();
  return null;
}

export function clearSession(): void {
  localStorage.removeItem(KEY);
}
