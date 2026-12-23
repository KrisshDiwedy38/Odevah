import { ZERO_POINTS_AT } from "../config";
import { TRAITS, type PerTrait, type SongValues, type Trait } from "./types";

// How far off target a value is. Only going under counts for danceability, and only going over for vocals.
function missBy(trait: Trait, value: number, target: number): number {
  if (trait === "dance") return Math.max(0, target - value);
  if (trait === "vocals") return Math.max(0, value - target);
  return Math.abs(value - target);
}

// 0 to 100. A missing value's points are shared across the traits the song does have.
export function scoreSong(values: SongValues, targets: PerTrait<number>, weights: PerTrait<number>): number {
  let earned = 0;
  let possible = 0;
  for (const trait of TRAITS) {
    const value = values[trait];
    if (value === null) continue;
    const closeness = Math.max(0, 1 - missBy(trait, value, targets[trait]) / ZERO_POINTS_AT[trait]);
    earned += weights[trait] * closeness;
    possible += weights[trait];
  }
  return possible > 0 ? (earned / possible) * 100 : 0;
}
