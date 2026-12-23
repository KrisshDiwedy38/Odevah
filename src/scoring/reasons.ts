import { RISING_END } from "../session/phase";
import type { History } from "../learning/history";
import type { PlannedSong } from "./types";
import { splitArtists } from "./artists";

const CALM_BELOW = 45;
const LIVELY_ABOVE = 70;
const NO_VOCALS_UP_TO = 10;
const FEW_VOCALS_UP_TO = 40;
const CLOSE_BPM = 6;
const SESSIONS_FINISHED_IN = 3;

export interface ReasonFacts {
  replayedArtists: Set<string>;
  finishedLately: Set<string>; // song IDs finished in each of the last 3 sessions
}

export function gatherFacts(history: History): ReasonFacts {
  const replays = new Map<string, number>();
  for (const play of history.plays) {
    if (play.result !== "replayed") continue;
    for (const artist of splitArtists(play.artists)) replays.set(artist, (replays.get(artist) ?? 0) + 1);
  }

  const lastSessions = history.sessions.slice(-SESSIONS_FINISHED_IN);
  const finishedPerSession = lastSessions.map(
    (session) =>
      new Set(
        history.plays
          .filter((p) => p.sessionId === session.id && (p.result === "finished" || p.result === "replayed"))
          .map((p) => p.songId),
      ),
  );
  const [first, ...others] = finishedPerSession;
  const inAll = lastSessions.length < SESSIONS_FINISHED_IN ? [] : [...first].filter((id) => others.every((s) => s.has(id)));

  return {
    replayedArtists: new Set([...replays].filter(([, times]) => times >= 2).map(([artist]) => artist)),
    finishedLately: new Set(inAll),
  };
}

function vocalsPhrase(vocals: number | null): string | null {
  if (vocals === null) return null;
  if (vocals <= NO_VOCALS_UP_TO) return "no vocals";
  return vocals <= FEW_VOCALS_UP_TO ? "few vocals" : null;
}

function bpmPhrase(song: PlannedSong): string | null {
  const { bpm } = song.values;
  if (bpm === null) return null;
  const target = Math.round(song.targets.bpm);
  return `close to ${Math.abs(bpm - target) <= CLOSE_BPM ? target : Math.round(bpm)} BPM`;
}

function sentence(parts: (string | null)[]): string {
  const text = parts.filter((part) => part !== null).join(", ");
  return text.charAt(0).toUpperCase() + text.slice(1);
}

function reasonFor(song: PlannedSong, index: number, playlist: PlannedSong[], facts: ReasonFacts): string {
  const { energy } = song.values;
  if (song.isTest) return "New to this mix, trying it out";
  if (facts.finishedLately.has(song.id)) return "You finished it in your last 3 sessions";
  const favourite = splitArtists(song.artists).find((artist) => facts.replayedArtists.has(artist));
  if (favourite) return `You often replay ${favourite}`;

  const vocals = vocalsPhrase(song.values.vocals);
  const bpm = bpmPhrase(song);
  const isCalm = energy !== null && energy < CALM_BELOW;

  if (index === playlist.length - 1 && isCalm) return "Slow and calm to finish";
  const peak = Math.max(...playlist.map((s) => s.values.energy ?? 0));
  if (playlist.length > 2 && energy === peak && bpm) return sentence(["your peak", bpm]);

  // The curve's direction here, from the energy it was aiming for just before.
  const before = playlist[index - 1]?.targets.energy;
  if (before !== undefined && vocals) {
    if (song.point >= RISING_END && song.targets.energy < before) return sentence(["easing off", vocals]);
    if (song.point > 0.5 && song.targets.energy > before) return sentence(["building up", vocals]);
  }

  const mood = isCalm ? "calm" : energy !== null && energy > LIVELY_ABOVE ? "lively" : null;
  const parts = [mood, vocals, bpm];
  return parts.some((part) => part !== null) ? sentence(parts) : "Steady energy";
}

// Needs the finished list, since some reasons depend on the songs around it.
export function addReasons(playlist: PlannedSong[], history: History): PlannedSong[] {
  const facts = gatherFacts(history);
  return playlist.map((song, index) => ({ ...song, reason: reasonFor(song, index, playlist, facts) }));
}
