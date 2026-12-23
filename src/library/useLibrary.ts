import { useEffect, useRef, useState } from "react";
import { emptySpotifyCopy, loadLibrary, type Library } from "./loadLibrary";

const UNTICKED_KEY = "odevah_unticked_playlists";

// Saves what's off rather than what's on, so new playlists start ticked.
function loadUntickedIds(): Set<string> {
  const raw = localStorage.getItem(UNTICKED_KEY);
  return new Set(raw ? (JSON.parse(raw) as string[]) : []);
}

export function useLibrary(accessToken: string | null) {
  const [library, setLibrary] = useState<Library | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [untickedIds, setUntickedIds] = useState(loadUntickedIds);
  const spotifyCopy = useRef(emptySpotifyCopy());

  useEffect(() => {
    if (!accessToken) return;
    // Changing a tick starts a new load, so cancel the one already running.
    const controller = new AbortController();
    const onUpdate = (latest: Library) => {
      setLibrary(latest);
      setError(null);
    };
    loadLibrary(accessToken, untickedIds, spotifyCopy.current, onUpdate, controller.signal).catch((err) => {
      if (!controller.signal.aborted) setError((err as Error).message);
    });
    return () => controller.abort();
  }, [accessToken, untickedIds]);

  function togglePlaylist(id: string) {
    const next = new Set(untickedIds);
    if (!next.delete(id)) next.add(id);
    localStorage.setItem(UNTICKED_KEY, JSON.stringify([...next]));
    setUntickedIds(next);
  }

  return { library, error, untickedIds, togglePlaylist };
}
