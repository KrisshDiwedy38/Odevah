import { spotifyLink } from "../api/spotify";
import type { ScorableSong } from "../scoring/types";

type CoverSize = "row" | "list" | "playing" | "large";

export function Cover({ song, size }: { song: ScorableSong; size: CoverSize }) {
  const url = size === "large" ? song.largeCoverUrl : song.coverUrl;
  const className = `cover cover--${size}`;
  return url ? <img className={className} src={url} alt="" /> : <div className={className} />;
}

// Spotify asks for song names to link back to the song.
export function SongLink({ song }: { song: ScorableSong }) {
  return (
    <a className="song-link" href={spotifyLink(song.id)} target="_blank" rel="noreferrer">
      {song.name}
    </a>
  );
}
