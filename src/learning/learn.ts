import { LEARNED_POINTS, ZERO_POINTS_AT } from "../config";
import { splitArtists } from "../scoring/artists";
import { TRAITS, type PerTrait, type ScorableSong, type Trait } from "../scoring/types";
import { blend, confidence, Evidence, groupByShare, shareWith, type Opinion, type SessionKind } from "./evidence";
import type { Cleared, Play } from "./types";

export const traitKey = (type: string, trait: Trait) => `trait:${type}:${trait}`;
export const artistKey = (artist: string) => `artist:${artist}`;
export const songKey = (songId: string) => `song:${songId}`;

function isCleared(play: Play, key: string, cleared: Cleared): boolean {
  return play.date <= (cleared[key] ?? 0);
}

// "Too loud" and "Lyrics" blame one trait, so those skips say nothing about the artist, the song or anything else.
function blamedTrait(play: Play): Trait | null {
  if (play.reason === "too loud") return "energy";
  if (play.reason === "lyrics") return "vocals";
  return null;
}

// -1 prefers less than the target, +1 prefers more. 0 is no opinion.
export function learnTrait(
  plays: Play[],
  trait: Trait,
  kind: SessionKind,
  usualTargets: PerTrait<number>, // stands in for plays without a target, which are head start answers
  cleared: Cleared,
  now: number,
): number {
  const counted = plays.filter((play) => !isCleared(play, traitKey(kind.type, trait), cleared));
  const groups = groupByShare(counted, (play) => shareWith(play, kind));
  return blend(groups.map((group) => ({ share: group.share, ...traitOpinion(group.plays, trait, usualTargets, now) })));
}

// Compares songs above the target with songs below it. If both did equally
// badly the difference is 0, so a bad day teaches nothing about any trait.
function traitOpinion(
  plays: Play[],
  trait: Trait,
  usualTargets: PerTrait<number>,
  now: number,
): Omit<Opinion, "share"> {
  const above = new Evidence();
  const below = new Evidence();
  let wasBlamed = false;

  for (const play of plays) {
    const value = play.values[trait];
    if (value === null) continue;
    const blamed = blamedTrait(play);
    if (blamed !== null && blamed !== trait) continue;

    const difference = value - (play.targets ?? usualTargets)[trait];
    if (blamed === trait) {
      above.add(play, now);
      wasBlamed = true;
    } else if (difference > 0) above.add(play, now);
    else if (difference < 0) below.add(play, now);
  }

  // With nothing to compare against there's no lesson, unless the user said what was wrong.
  if ((above.isEmpty || below.isEmpty) && !wasBlamed) return { value: 0, confidence: 0 };

  const sessions = new Set([...above.sessionIds, ...below.sessionIds]).size;
  return {
    value: Math.max(-1, Math.min(1, above.average - below.average)),
    confidence: confidence(above.songWeight + below.songWeight, sessions),
  };
}

// An artist skipped across 2 or more work types is someone the user just
// doesn't like, so those plays count fully everywhere.
export function artistsSkippedEverywhere(plays: Play[]): Set<string> {
  const typesByArtist = new Map<string, Set<string>>();
  for (const play of plays) {
    const isSkip = play.result === "skipped" || play.result === "skipped early";
    if (!isSkip || play.ignored || play.reason !== null || play.type === null) continue;
    for (const artist of splitArtists(play.artists)) {
      typesByArtist.set(artist, (typesByArtist.get(artist) ?? new Set()).add(play.type));
    }
  }
  return new Set([...typesByArtist].filter(([, types]) => types.size >= 2).map(([artist]) => artist));
}

function addTo(map: Map<string, Play[]>, key: string, play: Play): void {
  const existing = map.get(key);
  if (existing) existing.push(play);
  else map.set(key, [play]);
}

// How much an artist or song is liked, from -1 to 1.
function likingOf(plays: Play[], shareOf: (play: Play) => number, now: number): number {
  const opinions = groupByShare(plays, shareOf).map((group): Opinion => {
    const evidence = new Evidence();
    for (const play of group.plays) evidence.add(play, now);
    return { share: group.share, value: evidence.average, confidence: evidence.confidence };
  });
  return blend(opinions);
}

// Builds the function that adds or removes up to 25 points from a song, based on past plays.
export function createLearnedScorer(
  plays: Play[],
  kind: SessionKind,
  usualTargets: PerTrait<number>,
  cleared: Cleared,
  now: number,
): (song: ScorableSong, targets: PerTrait<number>) => number {
  const tastes = TRAITS.map((trait) => ({
    trait,
    strength: learnTrait(plays, trait, kind, usualTargets, cleared, now),
  }));

  const skippedEverywhere = artistsSkippedEverywhere(plays);
  const artistPlays = new Map<string, Play[]>();
  const songPlays = new Map<string, Play[]>();
  for (const play of plays) {
    if (blamedTrait(play)) continue;
    if (!isCleared(play, songKey(play.songId), cleared)) addTo(songPlays, play.songId, play);
    for (const artist of splitArtists(play.artists)) {
      if (!isCleared(play, artistKey(artist), cleared)) addTo(artistPlays, artist, play);
    }
  }

  const share = (play: Play) => shareWith(play, kind);
  const songLiking = new Map([...songPlays].map(([id, own]) => [id, likingOf(own, share, now)]));
  const artistLiking = new Map(
    [...artistPlays].map(([artist, own]) => [
      artist,
      likingOf(own, skippedEverywhere.has(artist) ? () => 1 : share, now),
    ]),
  );

  return (song, targets) => {
    let fit = 0;
    for (const { trait, strength } of tastes) {
      const value = song.values[trait];
      if (value === null || strength === 0) continue;
      const distance = Math.max(-1, Math.min(1, (value - targets[trait]) / ZERO_POINTS_AT[trait]));
      fit += strength * distance;
    }
    const traitPoints = Math.max(-1, Math.min(1, fit)) * LEARNED_POINTS.traits;

    // With several artists on a song, go by the one there's the strongest opinion on.
    const artistStrength = splitArtists(song.artists)
      .map((artist) => artistLiking.get(artist) ?? 0)
      .reduce((strongest, next) => (Math.abs(next) > Math.abs(strongest) ? next : strongest), 0);

    return (
      traitPoints + artistStrength * LEARNED_POINTS.artist + (songLiking.get(song.id) ?? 0) * LEARNED_POINTS.song
    );
  };
}
