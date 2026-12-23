import { useEffect, type ReactNode } from "react";
import { spotifyLink } from "../../api/spotify";
import type { SkipReason } from "../../learning/types";
import { planName } from "../../scoring/targets";
import { formatDuration } from "../../session/countdown";
import type { SessionView } from "../../session/engine";
import type { Phase } from "../../session/phase";
import { energyColor, energyCurve } from "../bars";
import { Cover, SongLink } from "../Song";
import { SpotifyLogo } from "../SpotifyLogo";

export interface ActiveActions {
  onTogglePlay: () => void;
  onPrevious: () => void;
  onSkip: () => void;
  onWhy: (reason: SkipReason) => void;
  onMood: (direction: "livelier" | "calmer") => void;
  onKeepGoing: () => void;
  onExtend: () => void;
  onDeclineExtension: () => void;
}

const PHASE_NAMES: Record<Phase, string> = { steady: "Settling in", rising: "In flow", taper: "Winding down" };

const REASONS: { reason: SkipReason; label: string }[] = [
  { reason: "too loud", label: "Too loud" },
  { reason: "lyrics", label: "Lyrics" },
  { reason: "bored", label: "Bored of it" },
  { reason: "not now", label: "Not now" },
];

const RING_BARS = 72;
const ICONS = {
  previous: "M6 5h2.4v14H6zM20 5v14L9.5 12z",
  play: "M8 5v14l11-7z",
  pause: "M7 5h3.6v14H7zM13.4 5H17v14h-3.6z",
  skip: "M15.6 5H18v14h-2.4zM4 5l10.5 7L4 19z",
};

function Icon({ name }: { name: keyof typeof ICONS }) {
  return (
    <svg viewBox="0 0 24 24" width="26" height="26" fill="currentColor" aria-hidden="true">
      <path d={ICONS[name]} />
    </svg>
  );
}

function Ring({ view }: { view: SessionView }) {
  // The last bar sits just before the first, so the curve stops one bar short of the end.
  const curve = energyCurve(view.plan, RING_BARS, (RING_BARS - 1) / RING_BARS);
  return (
    <svg viewBox="-300 -300 600 600" aria-hidden="true" className="ring-bars">
      <g strokeWidth="11" strokeLinecap="round">
        {curve.map((energy, i) => (
          <line
            key={i}
            y1="-190"
            y2={-(194 + energy * 1.45)}
            stroke={i / RING_BARS <= view.progress ? energyColor(energy) : "#31333D"}
            transform={`rotate(${i * (360 / RING_BARS)})`}
          />
        ))}
      </g>
    </svg>
  );
}

function PromptBox({ view, actions }: { view: SessionView; actions: ActiveActions }) {
  if (view.prompt === "why") {
    return (
      <div className="prompt">
        <h2 className="heading title-26">Why?</h2>
        <div className="prompt-buttons prompt-buttons--tight">
          {REASONS.map(({ reason, label }) => (
            <button key={reason} type="button" className="btn-small" onClick={() => actions.onWhy(reason)}>
              {label}
            </button>
          ))}
        </div>
      </div>
    );
  }
  if (view.prompt === "switch") {
    return (
      <div className="prompt">
        <h2 className="heading title-26">Not feeling this?</h2>
        <div className="prompt-buttons">
          <button type="button" className="btn-small btn-small--main" onClick={() => actions.onMood("livelier")}>
            Livelier
          </button>
          <button type="button" className="btn-small" onClick={() => actions.onMood("calmer")}>
            Calmer
          </button>
          <button type="button" className="btn-small" onClick={actions.onKeepGoing}>
            Keep going
          </button>
        </div>
      </div>
    );
  }
  if (view.prompt === "extend") {
    return (
      <div className="prompt">
        <h2 className="heading title-26">Add 30 more minutes?</h2>
        <div className="prompt-buttons">
          <button type="button" className="btn-small btn-small--main" onClick={actions.onExtend}>
            Extend
          </button>
          <button type="button" className="btn-small" onClick={actions.onDeclineExtension}>
            No thanks
          </button>
        </div>
      </div>
    );
  }
  return view.note ? <p className="text text--17">{view.note}</p> : null;
}

export function ActiveScreen({ header, view, actions }: { header: ReactNode; view: SessionView; actions: ActiveActions }) {
  const { onTogglePlay } = actions;
  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.code !== "Space" || event.repeat) return;
      // Space should still press a button in a prompt, or End session, when one has focus.
      const button = document.activeElement?.closest("button, a");
      if (button && !button.closest(".controls")) return;
      event.preventDefault();
      onTogglePlay();
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onTogglePlay]);

  return (
    <div className="page">
      {header}
      <main className="main main--side-by-side main--middle active">
        <div className="ring">
          <Ring view={view} />
          <div className="ring-center">
            <span role="timer" className="mono ring-time">
              {formatDuration(view.remainingSeconds)}
            </span>
            <span className="ring-phase">{PHASE_NAMES[view.phase]}</span>
          </div>
        </div>
        <div className="now-playing">
          <h1 className="heading title-32">{planName(view.plan)}</h1>
          <div className="now-song">
            <Cover song={view.song} size="playing" />
            <div className="now-names">
              <span className="now-title">
                <SongLink song={view.song} />
              </span>
              <span className="now-artist">{view.song.artists}</span>
              <span className="now-links">
                <a className="open-link" href={spotifyLink(view.song.id)} target="_blank" rel="noreferrer">
                  Open in Spotify
                </a>
                <SpotifyLogo />
              </span>
            </div>
          </div>
          <div className="controls">
            <button type="button" className="control" aria-label="Previous" onClick={actions.onPrevious}>
              <Icon name="previous" />
            </button>
            <button
              type="button"
              className="control control--play"
              aria-label={view.isPlaying ? "Pause" : "Play"}
              onClick={actions.onTogglePlay}
            >
              <Icon name={view.isPlaying ? "pause" : "play"} />
            </button>
            <button type="button" className="control" aria-label="Skip" onClick={actions.onSkip}>
              <Icon name="skip" />
            </button>
          </div>
          <div aria-live="polite" className="prompt-spot">
            <PromptBox view={view} actions={actions} />
          </div>
        </div>
      </main>
    </div>
  );
}
