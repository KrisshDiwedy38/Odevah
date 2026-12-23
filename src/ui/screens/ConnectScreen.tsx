import type { ReactNode } from "react";

const PROMISES = [
  { title: "Reads", text: "Liked Songs and playlists you own" },
  { title: "Plays", text: "Music in this tab, with play, pause and skip" },
  { title: "Never touches", text: "Your playlists, likes or followers" },
];

export function ConnectScreen({ header, onConnect }: { header: ReactNode; onConnect: () => void }) {
  return (
    <div className="page">
      {header}
      <main className="main main--side-by-side main--middle">
        <div className="intro intro--wide">
          <h1 className="heading title-60">Connect your account</h1>
          <p className="text text--20">
            Odevah reads your songs and plays music here. It never changes your library.
          </p>
          <button type="button" className="btn" onClick={onConnect}>
            Connect Spotify
          </button>
        </div>
        <ul className="promises">
          {PROMISES.map(({ title, text }) => (
            <li key={title}>
              <span className="heading title-26">{title}</span>
              <p className="text text--17">{text}</p>
            </li>
          ))}
        </ul>
      </main>
    </div>
  );
}
