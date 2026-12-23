import { useCallback, useEffect, useRef, useState } from "react";
import { getAccessToken } from "../auth/spotifyAuth";
import { emptySpotifyCopy, loadLibrary, type Library } from "./loadLibrary";

const UNTICKED_KEY = "odevah_unticked_playlists";

// Saves what's off rather than what's on, so new playlists start ticked.
function loadUntickedIds(): Set<string> {
  const raw = localStorage.getItem(UNTICKED_KEY);
  return new Set(raw ? (JSON.parse(raw) as string[]) : []);
}

export function useLibrary(isLoggedIn: boolean) {
  const [library, setLibrary] = useState<Library | null>(null);
  const [error, setError] = useState<Error | null>(null);
  const [untickedIds, setUntickedIds] = useState(loadUntickedIds);
  const [loadNumber, setLoadNumber] = useState(0); // going up starts another load
  const spotifyCopy = useRef(emptySpotifyCopy());

  useEffect(() => {
    if (!isLoggedIn) return;
    // Changing a tick starts a new load, so cancel the one already running.
    const controller = new AbortController();
    const onUpdate = (latest: Library) => {
      setLibrary(latest);
      setError(null);
    };
    loadLibrary(getAccessToken, untickedIds, spotifyCopy.current, onUpdate, controller.signal).catch((err) => {
      if (!controller.signal.aborted) setError(err as Error);
    });
    return () => controller.abort();
  }, [isLoggedIn, untickedIds, loadNumber]);

  const togglePlaylist = useCallback((id: string) => {
    setUntickedIds((current) => {
      const next = new Set(current);
      if (!next.delete(id)) next.add(id);
      localStorage.setItem(UNTICKED_KEY, JSON.stringify([...next]));
      return next;
    });
  }, []);

  // Songs that already have data are remembered, so this only looks up the ones that failed.
  const retry = useCallback(() => setLoadNumber((n) => n + 1), []);

  // For when a different account might log in next.
  const forget = useCallback(() => {
    localStorage.removeItem(UNTICKED_KEY);
    spotifyCopy.current = emptySpotifyCopy();
    setUntickedIds(new Set());
    setLibrary(null);
    setError(null);
  }, []);

  return { library, error, untickedIds, togglePlaylist, retry, forget };
}
