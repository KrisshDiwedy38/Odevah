import type { ReactNode } from "react";
import { planName, type SessionPlan } from "../../scoring/targets";
import { energyColor, energyCurve } from "../bars";

const BARS = 28;
const TALLEST = 180;
const PIXELS_PER_ENERGY = 3.4;
const WAVE_STEP_SECONDS = 0.06;

interface Props {
  header: ReactNode;
  plan: SessionPlan;
  progress: number; // 0 to 1
}

export function BuildingScreen({ header, plan, progress }: Props) {
  const curve = energyCurve(plan, BARS);
  const scale = Math.min(PIXELS_PER_ENERGY, TALLEST / Math.max(...curve));
  return (
    <div className="page">
      {header}
      <main className="main main--stacked building">
        <div aria-hidden="true" className="building-bars">
          {curve.map((energy, i) => (
            <div
              key={i}
              style={{
                height: Math.round(energy * scale),
                background: i < Math.round(progress * BARS) ? energyColor(energy) : undefined,
                animationDelay: `${i * WAVE_STEP_SECONDS}s`,
              }}
            />
          ))}
        </div>
        <h1 role="status" className="heading title-44 centered">
          Building your {planName(plan)} session...
        </h1>
      </main>
    </div>
  );
}
