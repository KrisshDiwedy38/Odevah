import { CURVES, DANCE_WEIGHT_WHEN_ON, DEEP, DEFAULT_LEVELS, LIGHT, LOWEST_ENERGY_TARGET, WEIGHTS } from "../config";
import type { Focus, PerTrait, ScorableSong, SessionTweak, WorkType } from "./types";

export const NO_TWEAK: SessionTweak = { energy: 0, vocals: 0 };

export interface SessionPlan {
  type: WorkType;
  focus: Focus;
  levels: PerTrait<number>;
  tweak: SessionTweak;
}

function clamp(value: number, low: number, high: number): number {
  return Math.min(high, Math.max(low, value));
}

function readCurve(curve: [number, number][], point: number): number {
  for (let i = 1; i < curve.length; i++) {
    const [endPoint, endValue] = curve[i];
    if (point > endPoint) continue;
    const [startPoint, startValue] = curve[i - 1];
    return startValue + ((endValue - startValue) * (point - startPoint)) / (endPoint - startPoint);
  }
  return curve[curve.length - 1][1];
}

// Background has no focus setting, so it always behaves like Normal.
const focusOf = (plan: SessionPlan): Focus => (plan.type === "Background" ? "Normal" : plan.focus);

export function energyAt(plan: SessionPlan, point: number): number {
  const focus = focusOf(plan);
  const focusShift = focus === "Deep" ? DEEP.energy : focus === "Light" ? LIGHT.energy : 0;
  const sliderShift = plan.levels.energy - DEFAULT_LEVELS[plan.type].energy;
  const energy = readCurve(CURVES[plan.type].energy, point) + focusShift + sliderShift + plan.tweak.energy;
  return clamp(energy, LOWEST_ENERGY_TARGET, 100);
}

export function bpmAt(plan: SessionPlan, point: number): number {
  const focusShift = focusOf(plan) === "Light" ? LIGHT.bpm : 0;
  const sliderShift = plan.levels.bpm - DEFAULT_LEVELS[plan.type].bpm;
  return readCurve(CURVES[plan.type].bpm, point) + focusShift + sliderShift;
}

export function bpmRange(plan: SessionPlan): { low: number; high: number } {
  const values = CURVES[plan.type].bpm.map(([point]) => bpmAt(plan, point));
  return { low: Math.min(...values), high: Math.max(...values) };
}

// Light focus lets more dancing into the types that normally ignore it.
function danceMinimum(plan: SessionPlan): number {
  const ignoresDance = WEIGHTS[plan.type].dance === 0;
  if (focusOf(plan) === "Light" && ignoresDance) return Math.max(LIGHT.danceMinimum, plan.levels.dance);
  return plan.levels.dance;
}

function vocalsLimit(plan: SessionPlan): number {
  const focus = focusOf(plan);
  let limit = plan.levels.vocals;
  if (focus === "Deep") limit += DEEP.vocals;
  if (focus === "Light") limit = Math.max(limit, LIGHT.vocalsLimit);
  return clamp(limit + plan.tweak.vocals, 0, 100);
}

// The BPM range the library actually covers, ignoring its slowest and fastest 10%.
export function libraryBpmRange(songs: ScorableSong[]): { low: number; high: number } | null {
  const sorted = songs.flatMap((song) => song.values.bpm ?? []).sort((a, b) => a - b);
  if (sorted.length === 0) return null;
  const at = (share: number) => sorted[Math.round(share * (sorted.length - 1))];
  return { low: at(0.1), high: at(0.9) };
}

// What the ideal song looks like at this point of the session. Danceability is
// a minimum and vocals a maximum. The rest are values to be close to.
export function targetsAt(
  plan: SessionPlan,
  point: number,
  libraryBpm: { low: number; high: number } | null,
): PerTrait<number> {
  const bpm = bpmAt(plan, point);
  return {
    energy: energyAt(plan, point),
    bpm: libraryBpm ? clamp(bpm, libraryBpm.low, libraryBpm.high) : bpm,
    dance: danceMinimum(plan),
    vocals: vocalsLimit(plan),
    mood: plan.levels.mood,
  };
}

export function weightsFor(plan: SessionPlan): PerTrait<number> {
  const weights = WEIGHTS[plan.type];
  if (weights.dance > 0 || danceMinimum(plan) === 0) return weights;
  return { ...weights, dance: DANCE_WEIGHT_WHEN_ON, vocals: weights.vocals - DANCE_WEIGHT_WHEN_ON };
}

// "Deep Coding", or just "Background", which has no focus.
export function planName(plan: SessionPlan): string {
  return plan.type === "Background" ? plan.type : `${plan.focus} ${plan.type}`;
}
