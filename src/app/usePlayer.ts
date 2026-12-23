import { useEffect, useRef } from "react";
import { SpotifyPlayer, type PlayerProblem } from "../session/player";

// Connects the in-tab player as soon as the user is logged in, so it's ready
// by the time they press Start and finds out early if they don't have Premium.
export function usePlayer(isLoggedIn: boolean, onProblem: (problem: PlayerProblem) => void) {
  const player = useRef<SpotifyPlayer | null>(null);
  const onProblemRef = useRef(onProblem);
  useEffect(() => {
    onProblemRef.current = onProblem;
  });

  useEffect(() => {
    if (!isLoggedIn) return;
    const created = new SpotifyPlayer();
    created.onProblem = (problem) => onProblemRef.current(problem);
    player.current = created;
    created.connect().catch((err) => {
      console.warn("Couldn't start Spotify's player:", err);
      onProblemRef.current("unsupported");
    });
    return () => created.close();
  }, [isLoggedIn]);

  return player;
}
