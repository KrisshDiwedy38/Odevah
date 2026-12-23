import type { ReactNode } from "react";
import { Logo } from "../Logo";

export type Problem = "too few songs" | "login expired" | "no premium" | "connect failed";

const TEXT: Record<Problem, { title: string; text: string; main: string; other?: string }> = {
  "too few songs": {
    title: "Not enough songs fit this session",
    text: "Tick more playlists or pick a shorter length.",
    main: "Choose playlists",
    other: "Change length",
  },
  "login expired": {
    title: "Spotify disconnected",
    text: "Reconnect to pick up where you left off.",
    main: "Reconnect",
  },
  "no premium": {
    title: "This needs Spotify Premium",
    text: "Odevah plays full songs in this tab, and Spotify only allows that on Premium.",
    main: "Try another account",
  },
  "connect failed": {
    title: "Couldn’t connect",
    text: "Check your Client ID and redirect link, then try again.",
    main: "Try again",
    other: "Check Client ID",
  },
};

interface Props {
  header: ReactNode;
  problem: Problem;
  onMain: () => void;
  onOther: () => void;
}

export function ProblemScreen({ header, problem, onMain, onOther }: Props) {
  const { title, text, main, other } = TEXT[problem];
  return (
    <div className="page">
      {header}
      <main className="main main--side-by-side main--middle problem">
        <Logo size={300} look="stuck" />
        <div className="problem-text">
          <h1 className="heading title-56">{title}</h1>
          <p className="text text--20">{text}</p>
          <div className="buttons problem-buttons">
            <button type="button" className="btn" onClick={onMain}>
              {main}
            </button>
            {other && (
              <button type="button" className="btn btn--quiet" onClick={onOther}>
                {other}
              </button>
            )}
          </div>
        </div>
      </main>
    </div>
  );
}
