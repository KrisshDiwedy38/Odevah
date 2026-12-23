import { FULL_CONFIDENCE } from "../config";
import { splitArtists } from "../scoring/artists";
import { FOCUSES, TRAITS, WORK_TYPES, type PerTrait, type Trait, type WorkType } from "../scoring/types";
import { Evidence, signalOf } from "./evidence";
import { artistKey, learnTrait, songKey, traitKey } from "./learn";
import type { Cleared, Play } from "./types";

// One line on the "What it learned" page.
export interface Insight {
  key: string; // what Undo clears
  text: string;
  type: WorkType | "All";
  where: string;
  sureness: "Sure" | "Fairly sure" | "Still learning";
  from: string;
  strength: number;
}

// Weaker than this and it's more likely noise than a pattern.
const WORTH_SHOWING = 0.08;
const MIN_PLAYS = 3;

const DOING: Record<WorkType, string> = {
  Coding: "when coding",
  Study: "when studying",
  Creative: "for creative work",
  Background: "in the background",
};

// What leaning towards less or more of each trait means in plain words.
const TRAIT_TEXT: Record<Trait, { less: string; more: string }> = {
  energy: { less: "You skip high-energy songs", more: "You like more energy" },
  bpm: { less: "You skip faster songs", more: "You like faster songs" },
  dance: { less: "You skip very danceable songs", more: "You like very danceable songs" },
  vocals: { less: "You skip vocal-heavy songs", more: "You like songs with vocals" },
  mood: { less: "You skip upbeat songs", more: "You like upbeat songs" },
};

function count(n: number, word: string): string {
  return `${n} ${word}${n === 1 ? "" : "s"}`;
}

function sureness(plays: number, sessions: number): Insight["sureness"] {
  const share = Math.min(1, plays / FULL_CONFIDENCE.songs) * Math.min(1, sessions / FULL_CONFIDENCE.sessions);
  if (share >= 1) return "Sure";
  return share >= 0.5 ? "Fairly sure" : "Still learning";
}

function sessionsIn(plays: Play[]): number {
  return new Set(plays.map((play) => play.sessionId)).size;
}

function traitInsights(
  plays: Play[],
  usualTargets: Record<WorkType, PerTrait<number>>,
  cleared: Cleared,
  now: number,
): Insight[] {
  const insights: Insight[] = [];
  for (const type of WORK_TYPES) {
    for (const trait of TRAITS) {
      // Show each trait once per work type, for the focus it's clearest in.
      const byFocus = FOCUSES.flatMap((focus): Insight[] => {
        const own = plays.filter(
          (play) =>
            play.type === type &&
            play.focus === focus &&
            play.values[trait] !== null &&
            play.date > (cleared[traitKey(type, trait)] ?? 0) &&
            play.result !== "regenerated" &&
            signalOf(play) !== 0,
        );
        const leaning = learnTrait(plays, trait, { type, focus }, usualTargets[type], cleared, now);
        const strength = Math.abs(leaning);
        if (own.length < MIN_PLAYS || strength < WORTH_SHOWING) return [];
        const words = leaning < 0 ? TRAIT_TEXT[trait].less : TRAIT_TEXT[trait].more;
        const sessions = sessionsIn(own);
        return [
          {
            key: traitKey(type, trait),
            text: `${words} ${DOING[type]}`,
            type,
            where: type === "Background" ? type : `${type}, ${focus}`,
            sureness: sureness(own.length, sessions),
            from: `${count(own.length, "song")} in ${count(sessions, "session")}`,
            strength,
          },
        ];
      });
      const clearest = byFocus.sort((a, b) => b.strength - a.strength)[0];
      if (clearest) insights.push(clearest);
    }
  }
  return insights;
}

// Artists and single songs work the same way, so they share this.
function opinionInsight(key: string, name: string, plays: Play[], cleared: Cleared, now: number): Insight[] {
  const counted = plays.filter(
    (play) =>
      play.date > (cleared[key] ?? 0) &&
      play.type !== null &&
      play.result !== "regenerated" &&
      play.reason === null &&
      signalOf(play) !== 0,
  );
  const evidence = new Evidence();
  for (const play of counted) evidence.add(play, now);
  const strength = evidence.average * evidence.confidence;
  if (counted.length < MIN_PLAYS || Math.abs(strength) < WORTH_SHOWING) return [];

  const replays = counted.filter((play) => play.result === "replayed").length;
  const types = [...new Set(counted.map((play) => play.type!))];
  const sessions = sessionsIn(counted);
  return [
    {
      key,
      text: strength < 0 ? `You often skip ${name}` : replays >= 2 ? `You often replay ${name}` : `You like ${name}`,
      type: types.length === 1 ? types[0] : "All",
      where: types.length === 1 ? types[0] : "Every work type",
      sureness: sureness(counted.length, sessions),
      from: `${count(counted.length, "play")} in ${count(sessions, "session")}`,
      strength: Math.abs(strength),
    },
  ];
}

function groupPlays(plays: Play[], keysOf: (play: Play) => string[]): Map<string, Play[]> {
  const groups = new Map<string, Play[]>();
  for (const play of plays) {
    for (const key of keysOf(play)) groups.set(key, [...(groups.get(key) ?? []), play]);
  }
  return groups;
}

export function findInsights(
  plays: Play[],
  usualTargets: Record<WorkType, PerTrait<number>>,
  cleared: Cleared,
  now: number,
): Insight[] {
  const byArtist = groupPlays(plays, (play) => splitArtists(play.artists));
  const bySong = groupPlays(plays, (play) => [play.songId]);
  return [
    ...traitInsights(plays, usualTargets, cleared, now),
    ...[...byArtist].flatMap(([artist, own]) => opinionInsight(artistKey(artist), artist, own, cleared, now)),
    ...[...bySong].flatMap(([id, own]) => opinionInsight(songKey(id), own[own.length - 1].name, own, cleared, now)),
  ].sort((a, b) => b.strength - a.strength);
}
