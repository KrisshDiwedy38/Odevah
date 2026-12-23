import { useState, type ReactNode } from "react";
import { BPM_SLIDER } from "../../config";
import { LIKED_SONGS, type Library } from "../../library/loadLibrary";
import { TRAITS, WORK_TYPES, type PerTrait, type Trait } from "../../scoring/types";
import { energyColor } from "../bars";
import { Dialog } from "../Dialog";
import type { AllLevels } from "./LevelsScreen";

interface Props {
  header: ReactNode;
  levels: AllLevels;
  library: Library | null;
  untickedIds: Set<string>;
  onEditLevels: () => void;
  onChoosePlaylists: () => void;
  onRetry: () => void;
  onReconnect: () => void;
  onDisconnect: () => void;
}

const BAR_HEIGHT = 44;
const SHORTEST_BAR = 4;

function levelShare(trait: Trait, value: number): number {
  return trait === "bpm" ? (value - BPM_SLIDER.min) / (BPM_SLIDER.max - BPM_SLIDER.min) : value / 100;
}

function LevelBars({ levels }: { levels: PerTrait<number> }) {
  return (
    <div aria-hidden="true" className="level-bars">
      {TRAITS.map((trait) => {
        const share = levelShare(trait, levels[trait]);
        return (
          <div
            key={trait}
            style={{
              height: Math.max(SHORTEST_BAR, Math.round(share * BAR_HEIGHT)),
              background: energyColor(20 + share * 65),
            }}
          />
        );
      })}
    </div>
  );
}

function playlistText(library: Library, untickedIds: Set<string>): string {
  const on = library.playlists.filter((p) => p.canRead && !untickedIds.has(p.id)).length;
  const unreadable = library.playlists.filter((p) => !p.canRead).length;
  const parts = [
    untickedIds.has(LIKED_SONGS) ? null : "Liked Songs",
    on > 0 ? `${on} playlist${on === 1 ? "" : "s"}` : null,
  ].filter((part) => part !== null);
  const isOn = parts.length > 0 ? `${parts.join(" and ")} on.` : "Nothing is on.";
  return unreadable > 0 ? `${isOn} ${unreadable} can’t be read.` : isOn;
}

function dataText({ counts }: Library): string {
  const [total, ready, none, failed] = [counts.total, counts.withData, counts.notFound, counts.failed].map((n) =>
    n.toLocaleString(),
  );
  return `${total} songs: ${ready} ready, ${none} with no data, ${failed} failed.`;
}

function Row({ title, children, buttons }: { title: string; children: ReactNode; buttons: ReactNode }) {
  return (
    <section className="setting">
      <h2 className="heading title-26 setting-title">{title}</h2>
      <div className="setting-body">{children}</div>
      <div className="setting-buttons">{buttons}</div>
    </section>
  );
}

export function SettingsScreen(props: Props) {
  const { header, levels, library, untickedIds } = props;
  const [isAsking, setIsAsking] = useState(false);

  return (
    <div className="page">
      {header}
      <main className="main main--stacked settings">
        <h1 className="heading title-52">Settings</h1>
        <div className="setting-list">
          <Row
            title="Levels"
            buttons={
              <button type="button" className="btn btn--quiet btn--compact" onClick={props.onEditLevels}>
                Edit levels
              </button>
            }
          >
            <div className="level-sets">
              {WORK_TYPES.map((type) => (
                <div key={type} className="level-set">
                  <LevelBars levels={levels[type]} />
                  <span>{type}</span>
                </div>
              ))}
            </div>
          </Row>
          <Row
            title="Playlists"
            buttons={
              <button type="button" className="btn btn--quiet btn--compact" onClick={props.onChoosePlaylists}>
                Choose playlists
              </button>
            }
          >
            <p className="text text--18">{library && playlistText(library, untickedIds)}</p>
          </Row>
          <Row
            title="Song data"
            buttons={
              library !== null &&
              library.counts.failed > 0 && (
                <button type="button" className="btn-small" onClick={props.onRetry}>
                  Retry failed
                </button>
              )
            }
          >
            <p className="text text--18">{library && dataText(library)}</p>
          </Row>
          <Row
            title="Spotify account"
            buttons={
              <>
                <button type="button" className="btn-small" onClick={props.onReconnect}>
                  Reconnect
                </button>
                <button type="button" className="btn-small btn-small--danger" onClick={() => setIsAsking(true)}>
                  Disconnect
                </button>
              </>
            }
          >
            <p className="text text--18">Connected. Your Client ID is saved in this browser.</p>
          </Row>
        </div>
      </main>
      {isAsking && (
        <Dialog
          title="Disconnect Spotify?"
          text="This deletes your saved songs and everything Odevah learned. It can’t be undone."
          confirmLabel="Disconnect"
          onConfirm={props.onDisconnect}
          onCancel={() => setIsAsking(false)}
        />
      )}
    </div>
  );
}
