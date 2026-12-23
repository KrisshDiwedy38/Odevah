import { describe, expect, it } from "vitest";
import { scoreSong } from "./score";
import type { PerTrait, SongValues } from "./types";

const targets: PerTrait<number> = { energy: 50, bpm: 110, dance: 60, vocals: 30, mood: 50 };
const weights: PerTrait<number> = { energy: 30, bpm: 20, dance: 20, vocals: 20, mood: 10 };
const perfect: SongValues = { energy: 50, bpm: 110, dance: 60, vocals: 30, mood: 50 };
const score = (change: Partial<SongValues>) => scoreSong({ ...perfect, ...change }, targets, weights);

describe("scoreSong", () => {
  it("gives 100 when everything is on target", () => {
    expect(score({})).toBe(100);
  });

  it("drops evenly to zero at 40 away for energy", () => {
    expect(score({ energy: 70 })).toBeCloseTo(85); // half of energy's 30 points
    expect(score({ energy: 30 })).toBeCloseTo(85);
    expect(score({ energy: 90 })).toBeCloseTo(70);
    expect(score({ energy: 100 })).toBeCloseTo(70); // never below zero
  });

  it("only takes points for vocals over the limit", () => {
    expect(score({ vocals: 0 })).toBe(100);
    expect(score({ vocals: 55 })).toBeCloseTo(90); // 25 of 50 over
  });

  it("only takes points for danceability under the minimum", () => {
    expect(score({ dance: 100 })).toBe(100);
    expect(score({ dance: 40 })).toBeCloseTo(90); // 20 of 40 under
  });

  it("shares a missing value's points across the others", () => {
    expect(score({ energy: null })).toBe(100);
    // Mood earns nothing, and is now 10 of the remaining 70 points.
    expect(score({ energy: null, mood: 100 })).toBeCloseTo((60 / 70) * 100);
  });

  it("gives 0 when nothing is known", () => {
    expect(scoreSong({ energy: null, bpm: null, dance: null, vocals: null, mood: null }, targets, weights)).toBe(0);
  });
});
