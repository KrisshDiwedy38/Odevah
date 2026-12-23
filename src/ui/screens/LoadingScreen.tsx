import type { ReactNode } from "react";
import { Logo } from "../Logo";

export type Moment = "connect" | "find songs" | "start session" | "reconnect" | "disconnect";
export type LoadingStage = "waiting" | "slow" | "success";

const TEXT: Record<Moment, { waiting: string; slow: string; success: string; next: string }> = {
  connect: {
    waiting: "Connecting to Spotify",
    slow: "Still connecting to Spotify",
    success: "Connected",
    next: "Taking you to your songs",
  },
  "find songs": {
    waiting: "Finding your songs",
    slow: "Still finding your songs",
    success: "Found your songs",
    next: "Taking you to your playlists",
  },
  "start session": {
    waiting: "Starting your music",
    slow: "Still starting your music",
    success: "Ready",
    next: "Starting your session",
  },
  reconnect: {
    waiting: "Reconnecting to Spotify",
    slow: "Still reconnecting to Spotify",
    success: "Back online",
    next: "Taking you back to your session",
  },
  disconnect: {
    waiting: "Clearing your data",
    slow: "Still clearing your data",
    success: "All cleared",
    next: "Taking you to the start",
  },
};

interface Props {
  header: ReactNode;
  moment: Moment;
  stage: LoadingStage;
  onRetry: () => void;
  onBack: () => void;
}

export function LoadingScreen({ header, moment, stage, onRetry, onBack }: Props) {
  const text = TEXT[moment];
  return (
    <div className="page">
      {header}
      <main className="main main--stacked loading">
        <Logo
          key={stage === "success" ? "success" : "waiting"}
          size={280}
          look={stage === "success" ? "colour" : "waiting"}
          className={stage === "success" ? "logo-pop" : undefined}
        />
        <div role="status" className={`loading-text${stage === "slow" ? " loading-text--slow" : ""}`}>
          <h1 className="heading title-48">{text[stage]}</h1>
          {stage === "slow" ? (
            <>
              <p className="text text--19">This is taking longer than usual. You can keep waiting or try again.</p>
              <div className="buttons loading-buttons">
                <button type="button" className="btn" onClick={onRetry}>
                  Try again
                </button>
                <button type="button" className="btn btn--quiet" onClick={onBack}>
                  Go back
                </button>
              </div>
            </>
          ) : (
            <div className="loading-next">{stage === "success" && text.next}</div>
          )}
        </div>
      </main>
    </div>
  );
}
