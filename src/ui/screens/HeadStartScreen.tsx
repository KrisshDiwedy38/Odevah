import { useEffect, type ReactNode } from "react";
import { DEFAULT_LEVELS } from "../../config";
import { NO_TWEAK } from "../../scoring/targets";
import type { ScorableSong } from "../../scoring/types";
import { energyColor, energyCurve } from "../bars";
import { Cover, SongLink } from "../Song";
import { SpotifyLogo } from "../SpotifyLogo";

interface Props {
  header: ReactNode;
  song: ScorableSong;
  number: number; // which song this is, from 1
  total: number;
  onAnswer: (wouldWork: boolean) => void;
  onSkip: () => void;
}

// The progress bars follow Coding's shape, only for looks.
const SHAPE = { type: "Coding", focus: "Normal", levels: DEFAULT_LEVELS.Coding, tweak: NO_TWEAK } as const;
const PIXELS_PER_ENERGY = 0.55;

export function HeadStartScreen({ header, song, number, total, onAnswer, onSkip }: Props) {
  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.repeat || event.ctrlKey || event.metaKey || event.altKey) return;
      const key = event.key.toLowerCase();
      if (key === "y") onAnswer(true);
      if (key === "n") onAnswer(false);
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onAnswer]);

  return (
    <div className="page">
      {header}
      <main className="main main--stacked head-start">
        <div className="head-start-song">
          <Cover song={song} size="large" />
          <div className="head-start-question">
            <h1 className="heading title-44">Would you work to this?</h1>
            <div>
              <div className="head-start-title">
                <SongLink song={song} />
              </div>
              <div className="head-start-artist">{song.artists}</div>
            </div>
            <div className="head-start-answers">
              <button type="button" className="btn-small btn-small--main" onClick={() => onAnswer(true)}>
                Yes
              </button>
              <button type="button" className="btn-small" onClick={() => onAnswer(false)}>
                No
              </button>
            </div>
            <SpotifyLogo />
          </div>
        </div>
        <div className="head-start-footer">
          <div className="head-start-progress">
            <span className="mono">
              {number} of {total}
            </span>
            <div aria-hidden="true" className="head-start-bars">
              {energyCurve(SHAPE, total).map((energy, i) => (
                <div
                  key={i}
                  style={{
                    height: energy * PIXELS_PER_ENERGY,
                    background: i < number ? energyColor(energy) : undefined,
                  }}
                />
              ))}
            </div>
          </div>
          <button type="button" className="btn btn--text" onClick={onSkip}>
            Skip this step
          </button>
        </div>
      </main>
    </div>
  );
}
