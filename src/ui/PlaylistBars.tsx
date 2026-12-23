import { energyColor } from "./bars";

interface Props {
  className: string;
  label: string;
  songs: { energy: number; durationMs: number; isSkipped?: boolean }[];
}

// One bar per song. Width is its length, height its energy next to the liveliest song.
export function PlaylistBars({ className, label, songs }: Props) {
  const highest = Math.max(1, ...songs.map((song) => song.energy));
  return (
    <div role="img" aria-label={label} className={`playlist-bars ${className}`}>
      {songs.map((song, i) => (
        <div
          key={i}
          className={song.isSkipped ? "is-skipped" : undefined}
          style={{
            flexGrow: song.durationMs / 1000,
            height: `${(song.energy / highest) * 100}%`,
            background: song.isSkipped ? undefined : energyColor(song.energy),
          }}
        />
      ))}
    </div>
  );
}
