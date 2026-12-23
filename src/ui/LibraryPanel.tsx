import { LOW_COVERAGE } from "../config";
import type { Library } from "../library/loadLibrary";

interface Props {
  library: Library | null;
  error: string | null;
  untickedIds: Set<string>;
  onTogglePlaylist: (id: string) => void;
}

const STAGE_LABEL = {
  "loading songs": "Loading your songs…",
  "looking up": "Looking up song data…",
  done: "Your songs",
};

export function LibraryPanel({ library, error, untickedIds, onTogglePlaylist }: Props) {
  if (error) return <p className="error-text">Couldn't load your library: {error}. Reload to try again.</p>;
  if (!library) return <div className="status-line">Loading your library…</div>;

  const { stage, counts, playlists } = library;
  // Failed songs are left out, since we don't know yet whether they have data.
  const checked = counts.withData + counts.notFound;
  const isLowCoverage = stage === "done" && checked > 0 && counts.withData / checked < LOW_COVERAGE;

  return (
    <div className="library">
      <div className="status-line" role="status">
        {STAGE_LABEL[stage]}
      </div>
      <dl className="library-counts">
        <div>
          <dt>Total</dt>
          <dd>{counts.total}</dd>
        </div>
        <div>
          <dt>With data</dt>
          <dd>{counts.withData}</dd>
        </div>
        <div>
          <dt>Not found</dt>
          <dd>{counts.notFound}</dd>
        </div>
        <div>
          <dt>Failed</dt>
          <dd>{counts.failed}</dd>
        </div>
      </dl>

      {stage === "done" && counts.failed > 0 && (
        <p className="error-text">Some lookups failed. Reload to try those songs again.</p>
      )}
      {isLowCoverage && (
        <p className="error-text">
          Only {Math.round((counts.withData / checked) * 100)}% of your songs have data, so playlists may not fit well.
        </p>
      )}

      {playlists.length > 0 && (
        <fieldset className="playlist-picker">
          <legend className="field-label">Playlists to use</legend>
          {playlists.map((playlist) => (
            <label key={playlist.id} className="playlist-row">
              <input
                type="checkbox"
                checked={playlist.canRead && !untickedIds.has(playlist.id)}
                disabled={!playlist.canRead}
                onChange={() => onTogglePlaylist(playlist.id)}
              />
              <span className="playlist-name">{playlist.name}</span>
              <span className="track-meta">{playlist.canRead ? playlist.trackCount : "can't read"}</span>
            </label>
          ))}
        </fieldset>
      )}
    </div>
  );
}
