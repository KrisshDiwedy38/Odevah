import { useMemo, useState, type ReactNode } from "react";
import { BPM_SLIDER, DEFAULT_LEVELS } from "../../config";
import { TRAITS, WORK_TYPES, type PerTrait, type ScorableSong, type Trait, type WorkType } from "../../scoring/types";
import { energyColor } from "../bars";
import { Choices } from "../Choices";
import { Cover, SongLink } from "../Song";
import { SpotifyLogo } from "../SpotifyLogo";

export type AllLevels = Record<WorkType, PerTrait<number>>;

interface Props {
  header: ReactNode;
  savedLevels: AllLevels;
  findMatches: (type: WorkType, levels: PerTrait<number>) => ScorableSong[];
  onSave: (levels: AllLevels) => void;
  onSkip: () => void;
}

const TRAIT_NAMES: PerTrait<string> = {
  energy: "Energy",
  bpm: "Speed",
  dance: "Danceability",
  vocals: "Vocals",
  mood: "Mood",
};

const SMALLEST_FILL = 8; // percent, so the handle always shows

const sliderRange = (trait: Trait) => (trait === "bpm" ? BPM_SLIDER : { min: 0, max: 100 });

function levelText(trait: Trait, value: number): string {
  if (trait === "bpm") return `${value} BPM`;
  return trait === "dance" && value === 0 ? "Off" : String(value);
}

export function LevelsScreen({ header, savedLevels, findMatches, onSave, onSkip }: Props) {
  const [type, setType] = useState<WorkType>("Coding");
  const [levels, setLevels] = useState(savedLevels);
  const current = levels[type];
  const matches = useMemo(() => findMatches(type, current), [findMatches, type, current]);

  return (
    <div className="page">
      {header}
      <main className="main main--stacked levels">
        <h1 className="heading title-52">How should each one sound?</h1>
        <Choices label="Work type" className="tabs tabs--large" options={WORK_TYPES} value={type} onChange={setType} />
        <div className="levels-columns">
          <div className="sliders">
            {TRAITS.map((trait) => {
              const { min, max } = sliderRange(trait);
              const share = (current[trait] - min) / (max - min);
              return (
                <div key={trait} className="slider">
                  <span className="mono slider-value">{levelText(trait, current[trait])}</span>
                  <div className="slider-track">
                    <input
                      type="range"
                      min={min}
                      max={max}
                      value={current[trait]}
                      aria-label={TRAIT_NAMES[trait]}
                      aria-valuetext={levelText(trait, current[trait])}
                      onChange={(event) =>
                        setLevels({ ...levels, [type]: { ...current, [trait]: Number(event.target.value) } })
                      }
                    />
                    <div className="slider-shape">
                      <div
                        className="slider-fill"
                        style={{
                          height: `${Math.max(SMALLEST_FILL, share * 100)}%`,
                          background: energyColor(20 + share * 65),
                        }}
                      >
                        <div className="slider-handle" />
                      </div>
                    </div>
                  </div>
                  <span className="slider-name">{TRAIT_NAMES[trait]}</span>
                </div>
              );
            })}
          </div>
          <section className="matches">
            <h2 className="heading title-26 matches-title">Songs that fit</h2>
            {matches.map((song) => (
              <div key={song.id} className="match">
                <Cover song={song} size="list" />
                <div className="song-names">
                  <div className="match-title">
                    <SongLink song={song} />
                  </div>
                  <div className="match-artist">{song.artists}</div>
                </div>
                <span className="mono match-bpm">{song.values.bpm === null ? "" : `${Math.round(song.values.bpm)} BPM`}</span>
              </div>
            ))}
            <SpotifyLogo />
          </section>
        </div>
        <div className="buttons buttons--middle">
          <button type="button" className="btn" onClick={() => onSave(levels)}>
            Save
          </button>
          <button
            type="button"
            className="btn-small btn-small--tall"
            onClick={() => setLevels({ ...levels, [type]: DEFAULT_LEVELS[type] })}
          >
            Reset {type}
          </button>
          <button type="button" className="btn btn--text" onClick={onSkip}>
            Skip for now
          </button>
        </div>
      </main>
    </div>
  );
}
