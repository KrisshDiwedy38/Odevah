import { useState, type ReactNode } from "react";
import { SESSION_MINUTES } from "../../config";
import { bpmRange, type SessionPlan } from "../../scoring/targets";
import { FOCUSES, WORK_TYPES, type Focus, type WorkType } from "../../scoring/types";
import { DURATION_PRESETS_MIN } from "../../session/presets";
import { energyColor, energyCurve } from "../bars";
import { Choices } from "../Choices";

interface Props {
  header: ReactNode;
  plan: SessionPlan;
  minutes: number;
  onType: (type: WorkType) => void;
  onFocus: (focus: Focus) => void;
  onMinutes: (minutes: number) => void;
  onBuild: () => void;
}

const ABOUT: Record<WorkType, string> = {
  Coding: "Slow climb, then wind down",
  Study: "Calm and almost flat",
  Creative: "Jumpy, dancey waves",
  Background: "Lively, keeps you company",
};
const CURVE_BARS = 56;
// The lowest energy worth drawing. One scale for every type, so Deep looks low and Light looks high.
const CURVE_FLOOR = 12;
const FLAT_SPREAD = 10;

const isPreset = (minutes: number) => (DURATION_PRESETS_MIN as readonly number[]).includes(minutes);

// Background aims for one speed, but songs land a little either side of it.
function bpmText(plan: SessionPlan): string {
  const { low, high } = bpmRange(plan);
  const spread = low === high ? FLAT_SPREAD : 0;
  return `${low - spread} to ${high + spread} BPM`;
}

export function NewSessionScreen({ header, plan, minutes, onType, onFocus, onMinutes, onBuild }: Props) {
  const [custom, setCustom] = useState(isPreset(minutes) ? "" : String(minutes));

  function changeCustom(text: string) {
    setCustom(text);
    const typed = Number(text);
    if (Number.isInteger(typed) && typed >= SESSION_MINUTES.min && typed <= SESSION_MINUTES.max) onMinutes(typed);
  }

  return (
    <div className="page">
      {header}
      <main className="main main--stacked new-session">
        <h1 className="heading title-56">What are you working on?</h1>
        <div role="group" aria-label="Work type" className="work-types">
          {WORK_TYPES.map((type) => (
            <button key={type} type="button" aria-pressed={type === plan.type} onClick={() => onType(type)}>
              <span className="heading work-type-name">{type}</span>
              <span className="work-type-about">{ABOUT[type]}</span>
            </button>
          ))}
        </div>
        <figure className="curve">
          <div role="img" aria-label="Energy through the session" className="curve-bars">
            {energyCurve(plan, CURVE_BARS).map((energy, i) => (
              <div
                key={i}
                style={{
                  height: `${Math.max(5, ((energy - CURVE_FLOOR) / (100 - CURVE_FLOOR)) * 100)}%`,
                  background: energyColor(energy),
                }}
              />
            ))}
          </div>
          <figcaption className="caption">
            <span>Start</span>
            <span>Energy through your session, {bpmText(plan)}</span>
            <span>{minutes} min</span>
          </figcaption>
        </figure>
        <div className="session-options">
          {plan.type !== "Background" && (
            <div className="option">
              <span>Focus</span>
              <Choices label="Focus" className="switch" options={FOCUSES} value={plan.focus} onChange={onFocus} />
            </div>
          )}
          <div className="option">
            <span>Length in minutes</span>
            <Choices
              label="Length in minutes"
              className="switch"
              options={DURATION_PRESETS_MIN}
              value={custom === "" ? (minutes as (typeof DURATION_PRESETS_MIN)[number]) : null}
              onChange={(preset) => {
                setCustom("");
                onMinutes(preset);
              }}
            />
          </div>
          <label className="option">
            Custom
            <input
              type="number"
              min={SESSION_MINUTES.min}
              max={SESSION_MINUTES.max}
              placeholder="min"
              value={custom}
              onChange={(event) => changeCustom(event.target.value)}
            />
          </label>
          <div className="spacer" />
          <button type="button" className="btn new-session-build" onClick={onBuild}>
            Build my playlist
          </button>
        </div>
      </main>
    </div>
  );
}
