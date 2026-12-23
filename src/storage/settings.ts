import { DEFAULT_LEVELS, RECENT_LISTS } from "../config";
import type { Cleared } from "../learning/types";
import type { Focus, PerTrait, WorkType } from "../scoring/types";

export type SetupStep = "welcome" | "client id" | "connect" | "songs" | "levels" | "head start" | "done";

// Small preferences, kept in localStorage as one object.
export interface Settings {
  setupStep: SetupStep;
  levels: Record<WorkType, PerTrait<number>>;
  focus: Record<WorkType, Focus>;
  lastType: WorkType;
  lastMinutes: number;
  recentPlaylists: string[][]; // song IDs, newest last
  restUntil: Record<string, number>; // songs marked "Bored of it"
  cleared: Cleared;
}

const KEY = "odevah_settings";

const DEFAULTS: Settings = {
  setupStep: "welcome",
  levels: DEFAULT_LEVELS,
  focus: { Coding: "Normal", Study: "Normal", Creative: "Normal", Background: "Normal" },
  lastType: "Coding",
  lastMinutes: 50,
  recentPlaylists: [],
  restUntil: {},
  cleared: {},
};

export function loadSettings(): Settings {
  const raw = localStorage.getItem(KEY);
  return raw ? { ...DEFAULTS, ...(JSON.parse(raw) as Partial<Settings>) } : DEFAULTS;
}

export function saveSettings(settings: Settings): void {
  localStorage.setItem(KEY, JSON.stringify(settings));
}

export function addRecentPlaylist(settings: Settings, songIds: string[]): Settings {
  return { ...settings, recentPlaylists: [...settings.recentPlaylists, songIds].slice(-RECENT_LISTS) };
}

// What Reset everything and Disconnect both wipe from settings. Levels are
// choices the user made, not something learned, so they stay.
export function forgetLearning(settings: Settings): Settings {
  return { ...settings, recentPlaylists: [], restUntil: {}, cleared: {} };
}
