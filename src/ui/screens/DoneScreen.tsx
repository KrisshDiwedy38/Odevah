import type { ReactNode } from "react";
import type { SessionSummary } from "../../session/engine";
import { PlaylistBars } from "../PlaylistBars";

interface Props {
  header: ReactNode;
  summary: SessionSummary;
  newInsight: string | null;
  onNewSession: () => void;
  onLearned: () => void;
}

const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? "" : "s"}`;

export function DoneScreen({ header, summary, newInsight, onNewSession, onLearned }: Props) {
  const { minutes, songsPlayed, skips, songs } = summary;
  return (
    <div className="page">
      {header}
      <main className="main main--stacked done">
        <div className="done-title">
          <h1 className="heading title-84">Nice work</h1>
          <p className="text text--24">
            {plural(minutes, "minute")}, {plural(songsPlayed, "song")} played, {plural(skips, "skip")}
          </p>
        </div>
        <PlaylistBars
          className="playlist-bars--done"
          label={`Your session, song by song. ${plural(skips, "song")} skipped.`}
          songs={songs}
        />
        <div className="done-footer">
          <div className="done-new">
            {newInsight && (
              <>
                <h2 className="heading title-26">New this time</h2>
                <p className="text text--18">{newInsight}.</p>
              </>
            )}
          </div>
          <div className="buttons">
            <button type="button" className="btn" onClick={onNewSession}>
              New session
            </button>
            <button type="button" className="btn btn--quiet" onClick={onLearned}>
              See what it learned
            </button>
          </div>
        </div>
      </main>
    </div>
  );
}
