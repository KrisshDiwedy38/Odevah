import type { ReactNode } from "react";
import { LIKED_SONGS, type Library } from "../../library/loadLibrary";
import { SpotifyLogo } from "../SpotifyLogo";

interface Props {
  header: ReactNode;
  library: Library;
  untickedIds: Set<string>;
  canContinue: boolean;
  onToggle: (id: string) => void;
  onRetry: () => void;
  onContinue: () => void;
}

const songCount = (count: number | null) => (count === null ? "" : `${count.toLocaleString()} song${count === 1 ? "" : "s"}`);

export function SongsScreen({ header, library, untickedIds, canContinue, onToggle, onRetry, onContinue }: Props) {
  const { counts, duplicates, likedCount, playlists } = library;
  const checked = counts.withData + counts.notFound + counts.failed;
  const share = (count: number) => (counts.total > 0 ? `${(count / counts.total) * 100}%` : "0");

  const sources = [
    { id: LIKED_SONGS, name: "Liked Songs", trackCount: likedCount },
    ...playlists.filter((playlist) => playlist.canRead),
  ];
  const unreadable = playlists.filter((playlist) => !playlist.canRead);
  const results = [
    { label: "Ready to use", count: counts.withData, kind: "ready" },
    { label: "No data", count: counts.notFound, kind: "no-data" },
    { label: "Failed", count: counts.failed, kind: "failed" },
  ];

  return (
    <div className="page">
      {header}
      <main className="main main--side-by-side">
        <div className="songs-status">
          <h1 className="heading title-52">Choose what Odevah can use</h1>
          <div className="songs-progress">
            <div className="songs-progress-text">
              <span>Checking songs</span>
              <span className="mono">
                {checked.toLocaleString()} of {counts.total.toLocaleString()}
              </span>
            </div>
            <div
              role="img"
              aria-label={`${counts.withData} ready, ${counts.notFound} with no data, ${counts.failed} failed, ${counts.total - checked} left to check`}
              className="songs-bar"
            >
              {results.map(({ kind, count }) => (
                <div key={kind} className={`fill--${kind}`} style={{ width: share(count) }} />
              ))}
            </div>
          </div>
          <div className="songs-counts">
            {results.map(({ label, count, kind }) => (
              <div key={kind}>
                <span className="heading title-36">{count.toLocaleString()}</span>
                <span className="songs-count-label">
                  <span aria-hidden="true" className={`dot fill--${kind}`} />
                  {label}
                </span>
              </div>
            ))}
          </div>
          <p className="text text--17">
            {counts.total.toLocaleString()} songs in total, after removing {duplicates.toLocaleString()} duplicates. Songs
            with no data are left out.
          </p>
          <div className="buttons">
            <button type="button" className="btn" disabled={!canContinue} onClick={onContinue}>
              Continue
            </button>
            {counts.failed > 0 && (
              <button type="button" className="btn-small btn-small--tall" onClick={onRetry}>
                Retry failed
              </button>
            )}
          </div>
        </div>
        <div className="sources">
          <ul className="source-list">
            {sources.map(({ id, name, trackCount }) => (
              <li key={id}>
                <label>
                  <input type="checkbox" checked={!untickedIds.has(id)} onChange={() => onToggle(id)} />
                  <span className="source-name">{name}</span>
                  <span className="mono source-count">{songCount(trackCount)}</span>
                </label>
              </li>
            ))}
            {unreadable.map(({ id, name }) => (
              <li key={id} className="source--unreadable">
                <span aria-hidden="true" className="source-dash">
                  –
                </span>
                <span className="source-unreadable-name">
                  {name}
                  <br />
                  <span className="source-why">Can’t read this one, since you don’t own it</span>
                </span>
              </li>
            ))}
          </ul>
          <SpotifyLogo />
        </div>
      </main>
    </div>
  );
}
