import { useCallback, useEffect, useRef, useState } from "react";
import { clearHistory, EMPTY_HISTORY, loadHistory, savePastSession, savePlays, type History } from "../learning/history";
import type { PastSession, Play } from "../learning/types";
import { loadSettings, saveSettings, type Settings } from "../storage/settings";

const warn = (err: unknown) => console.warn("Couldn't save what was learned:", err);

// Settings and history: everything the app remembers between visits. The refs
// always hold the newest version, so code outside React (the running session)
// never works with an old one.
export function useMemory() {
  const [settings, setSettings] = useState(loadSettings);
  const [history, setHistory] = useState<History>(EMPTY_HISTORY);
  const [isLoaded, setIsLoaded] = useState(false);
  const settingsRef = useRef(settings);
  const historyRef = useRef(history);

  const changeSettings = useCallback((change: (settings: Settings) => Settings) => {
    settingsRef.current = change(settingsRef.current);
    saveSettings(settingsRef.current);
    setSettings(settingsRef.current);
  }, []);

  const changeHistory = useCallback((next: History) => {
    historyRef.current = next;
    setHistory(next);
  }, []);

  useEffect(() => {
    loadHistory()
      .then(changeHistory)
      .catch(warn)
      .finally(() => setIsLoaded(true));
  }, [changeHistory]);

  const addPlays = useCallback(
    (plays: Play[]) => {
      changeHistory({ ...historyRef.current, plays: [...historyRef.current.plays, ...plays] });
      savePlays(plays).catch(warn);
    },
    [changeHistory],
  );

  const changePlays = useCallback(
    (ids: string[], change: Partial<Play>) => {
      const plays = historyRef.current.plays.map((play) => (ids.includes(play.id) ? { ...play, ...change } : play));
      changeHistory({ ...historyRef.current, plays });
      savePlays(plays.filter((play) => ids.includes(play.id))).catch(warn);
    },
    [changeHistory],
  );

  const addSession = useCallback(
    (session: PastSession) => {
      changeHistory({ ...historyRef.current, sessions: [...historyRef.current.sessions, session] });
      savePastSession(session).catch(warn);
    },
    [changeHistory],
  );

  const forgetHistory = useCallback(async () => {
    await clearHistory();
    changeHistory(EMPTY_HISTORY);
  }, [changeHistory]);

  return {
    settings,
    history,
    isLoaded,
    settingsRef,
    historyRef,
    changeSettings,
    addPlays,
    changePlays,
    addSession,
    forgetHistory,
  };
}
