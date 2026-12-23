import type { SessionPlan } from "../scoring/targets";
import { energyAt } from "../scoring/targets";

type Rgb = [number, number, number];
const FLOW: Rgb = [110, 140, 255];
const PURPLE: Rgb = [185, 140, 255];
const PEAK: Rgb = [255, 107, 74];

function mix(from: Rgb, to: Rgb, amount: number): string {
  return `rgb(${from.map((channel, i) => Math.round(channel + (to[i] - channel) * amount)).join(", ")})`;
}

// Flow at 20 or below, purple in the middle, Peak at 85 or above.
export function energyColor(energy: number): string {
  const heat = Math.max(0, Math.min(1, (energy - 20) / 65));
  return heat < 0.5 ? mix(FLOW, PURPLE, heat * 2) : mix(PURPLE, PEAK, (heat - 0.5) * 2);
}

// Energy targets at evenly spaced points of a session. `lastPoint` is 1 to
// include the very end, or lower for a ring, where the end meets the start.
export function energyCurve(plan: SessionPlan, bars: number, lastPoint = 1): number[] {
  return Array.from({ length: bars }, (_, i) => energyAt(plan, (i / (bars - 1)) * lastPoint));
}

export function formatMinutes(ms: number): string {
  const seconds = Math.round(ms / 1000);
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}
