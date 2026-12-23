import { useState, type ReactNode } from "react";
import type { Insight } from "../../learning/insights";
import { WORK_TYPES, type WorkType } from "../../scoring/types";
import { Choices } from "../Choices";
import { Dialog } from "../Dialog";

interface Props {
  header: ReactNode;
  insights: Insight[];
  skipsPerSession: number[]; // oldest first, every session that counts
  onUndo: (key: string) => void;
  onReset: () => void;
}

const FILTERS = ["All", ...WORK_TYPES] as const;
const SESSIONS_SHOWN = 8;
const TALLEST = 144;
const PIXELS_PER_SKIP = 24;
const SHORTEST = 4;

function SkipChart({ skips }: { skips: number[] }) {
  if (skips.length === 0) {
    return (
      <p className="text text--16">Nothing yet. A session shows up here once you play at least half of it.</p>
    );
  }

  const shown = skips.slice(-SESSIONS_SHOWN);
  const firstNumber = skips.length - shown.length + 1;
  const pixelsPerSkip = Math.min(PIXELS_PER_SKIP, TALLEST / Math.max(1, ...shown));
  const [first, last] = [shown[0], shown[shown.length - 1]];
  return (
    <>
      <div
        role="img"
        aria-label={`Skips in each of the last ${shown.length} sessions: ${shown.join(", ")}`}
        className="skip-chart"
      >
        {shown.map((count, i) => (
          <div key={i}>
            <span className="mono skip-count">{count}</span>
            <div className="skip-bar" style={{ height: Math.max(SHORTEST, count * pixelsPerSkip) }} />
            <span className="skip-session">{firstNumber + i}</span>
          </div>
        ))}
      </div>
      <p className="text text--16">
        {last < first && `Down from ${first} to ${last}. `}The goal is one skip or fewer by session 10.
      </p>
    </>
  );
}

export function LearnedScreen({ header, insights, skipsPerSession, onUndo, onReset }: Props) {
  const [filter, setFilter] = useState<WorkType | "All">("All");
  const [isAsking, setIsAsking] = useState(false);
  const shown = insights.filter((insight) => filter === "All" || insight.type === filter || insight.type === "All");

  return (
    <div className="page">
      {header}
      <main className="main main--stacked learned">
        <h1 className="heading title-52">What Odevah has picked up</h1>
        <div className="learned-columns">
          <div className="learned-list">
            <Choices label="Filter by work type" className="tabs" options={FILTERS} value={filter} onChange={setFilter} />
            <div className="insights">
              {shown.map((insight) => (
                <div key={insight.key} className="insight">
                  <div className="insight-text">
                    <span className="insight-title">{insight.text}</span>
                    <span className="insight-detail">
                      {insight.where}. {insight.sureness}, from {insight.from}
                    </span>
                  </div>
                  <button
                    type="button"
                    className="btn-small btn-small--short"
                    aria-label={`Undo: ${insight.text}`}
                    onClick={() => onUndo(insight.key)}
                  >
                    Undo
                  </button>
                </div>
              ))}
              {shown.length === 0 && (
                <div className="no-insights">
                  <p className="text text--18">Nothing yet. Finish a few sessions and patterns will show up here.</p>
                </div>
              )}
            </div>
          </div>
          <div className="learned-side">
            <h2 className="heading title-26">Skips per session</h2>
            <SkipChart skips={skipsPerSession} />
            <div className="learned-reset">
              <button type="button" className="btn-small btn-small--danger" onClick={() => setIsAsking(true)}>
                Reset everything
              </button>
            </div>
          </div>
        </div>
      </main>
      {isAsking && (
        <Dialog
          title="Reset everything?"
          text="This deletes everything Odevah learned. It can’t be undone."
          confirmLabel="Reset"
          onConfirm={() => {
            setIsAsking(false);
            onReset();
          }}
          onCancel={() => setIsAsking(false)}
        />
      )}
    </div>
  );
}
