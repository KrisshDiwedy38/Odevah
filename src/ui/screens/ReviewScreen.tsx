import type { ReactNode } from "react";
import { planName, type SessionPlan } from "../../scoring/targets";
import type { PlannedSong } from "../../scoring/types";
import { formatMinutes } from "../bars";
import { PlaylistBars } from "../PlaylistBars";
import { Cover, SongLink } from "../Song";
import { SpotifyLogo } from "../SpotifyLogo";

interface Props {
  header: ReactNode;
  plan: SessionPlan;
  minutes: number;
  songs: PlannedSong[];
  onStart: () => void;
  onRegenerate: () => void;
  onBack: () => void;
}

const energyOf = (song: PlannedSong) => song.values.energy ?? song.targets.energy;
const bpmOf = (song: PlannedSong) => Math.round(song.values.bpm ?? song.targets.bpm);

export function ReviewScreen({ header, plan, minutes, songs, onStart, onRegenerate, onBack }: Props) {
  const peak = songs.reduce((highest, song) => (energyOf(song) > energyOf(highest) ? song : highest));
  return (
    <div className="page">
      {header}
      <main className="main main--side-by-side review">
        <div className="review-summary">
          <h1 className="heading title-56">Your session is ready</h1>
          <p className="text text--20">
            {planName(plan)}, {songs.length} song{songs.length === 1 ? "" : "s"}, {minutes} min
          </p>
          <figure className="review-graph">
            <PlaylistBars
              className="playlist-bars--review"
              label={`Energy per song, with the peak at song ${songs.indexOf(peak) + 1}`}
              songs={songs.map((song) => ({ energy: energyOf(song), durationMs: song.durationMs }))}
            />
            <figcaption className="caption">
              <span>{bpmOf(songs[0])} BPM</span>
              <span>Peak {bpmOf(peak)} BPM</span>
              <span>{bpmOf(songs[songs.length - 1])} BPM</span>
            </figcaption>
          </figure>
          <div className="buttons review-buttons">
            <button type="button" className="btn review-start" onClick={onStart}>
              Start session
            </button>
            <button type="button" className="btn-small btn-small--tall" onClick={onRegenerate}>
              Regenerate
            </button>
            <button type="button" className="btn btn--quiet" onClick={onBack}>
              Back
            </button>
          </div>
        </div>
        <div className="review-songs">
          <ol className="song-rows">
            {songs.map((song) => (
              <li key={song.id}>
                <Cover song={song} size="row" />
                <div className="song-names">
                  <div className="row-title">
                    <SongLink song={song} />
                  </div>
                  <div className="row-artist">{song.artists}</div>
                </div>
                <span className="row-reason">{song.reason}</span>
                <span className="mono row-length">{formatMinutes(song.durationMs)}</span>
              </li>
            ))}
          </ol>
          <SpotifyLogo />
        </div>
      </main>
    </div>
  );
}
