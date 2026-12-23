import { Logo } from "../Logo";

export function WelcomeScreen({ onStart }: { onStart: () => void }) {
  return (
    <div className="welcome">
      <div className="welcome-text">
        <div className="welcome-name">Odevah</div>
        <h1 className="heading welcome-title">Music that fits your work</h1>
        <p className="welcome-about">Odevah turns your own Spotify songs into a playlist for each work session.</p>
        <button type="button" className="btn welcome-start" onClick={onStart}>
          Get started
        </button>
        <p className="welcome-needs">Needs Spotify Premium. Your data stays in this browser.</p>
      </div>
      <Logo className="welcome-logo" label="Odevah loop bars logo" />
    </div>
  );
}
