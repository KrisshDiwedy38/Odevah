import { useState, type ReactNode } from "react";

interface Props {
  header: ReactNode;
  redirectUri: string;
  savedClientId: string;
  onSave: (clientId: string) => void;
}

// Spotify Client IDs are always 32 hexadecimal characters.
const CLIENT_ID = /^[0-9a-f]{32}$/i;

export function ClientIdScreen({ header, redirectUri, savedClientId, onSave }: Props) {
  const [clientId, setClientId] = useState(savedClientId);
  const [isCopied, setIsCopied] = useState(false);
  const isValid = CLIENT_ID.test(clientId.trim());

  function save() {
    if (isValid) onSave(clientId.trim());
  }

  return (
    <div className="page">
      {header}
      <form
        className="main main--side-by-side main--middle"
        onSubmit={(event) => {
          event.preventDefault();
          save();
        }}
      >
        <div className="intro intro--narrow">
          <h1 className="heading title-60">Link your Spotify app</h1>
          <p className="text text--18">
            Spotify limits shared apps to five people, so you make your own. It takes about five minutes, and you only do
            it once.
          </p>
          <button type="submit" className="btn" aria-disabled={!isValid}>
            Save and continue
          </button>
        </div>
        <ol className="steps">
          <li>
            <span className="heading step-number">1</span>
            <p className="step-text">
              Open the{" "}
              <a href="https://developer.spotify.com/dashboard" target="_blank" rel="noreferrer">
                Spotify Developer Dashboard
              </a>{" "}
              and create an app.
            </p>
          </li>
          <li>
            <span className="heading step-number">2</span>
            <div className="step-body">
              <p className="step-text">Add this redirect link:</p>
              <div className="redirect">
                <code>{redirectUri}</code>
                <button
                  type="button"
                  className="btn-small"
                  onClick={() => void navigator.clipboard.writeText(redirectUri).then(() => setIsCopied(true))}
                >
                  {isCopied ? "Copied" : "Copy"}
                </button>
              </div>
            </div>
          </li>
          <li>
            <span className="heading step-number">3</span>
            <p className="step-text">Tick Web API and Web Playback SDK.</p>
          </li>
          <li>
            <span className="heading step-number">4</span>
            <div className="step-body">
              <p className="step-text">Paste your Client ID below.</p>
              <label className="client-id">
                Client ID
                <input
                  type="text"
                  placeholder="32 letters and numbers"
                  autoComplete="off"
                  spellCheck={false}
                  value={clientId}
                  onChange={(event) => setClientId(event.target.value)}
                />
              </label>
            </div>
          </li>
        </ol>
      </form>
    </div>
  );
}
