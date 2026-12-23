import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { fetchUserId, SpotifyApiError } from "./api/spotify";
import { LoadingGate } from "./app/LoadingGate";
import { findMatches, makePlaylist, regeneratedPlays, totalLength, usualTargets } from "./app/playlists";
import { useMemory } from "./app/useMemory";
import { usePlayer } from "./app/usePlayer";
import { getRedirectUri } from "./auth/pkce";
import {
  getAccessToken,
  getClientId,
  hasLogin,
  login,
  LoginNeededError,
  loginReturn,
  logout,
  setClientId,
} from "./auth/spotifyAuth";
import { BORED_REST_MS, COUNTS_AS_SESSION, HEAD_START_SONGS, LOADING, SESSION_MINUTES } from "./config";
import { headStartPlay, pickVariedSongs } from "./learning/headStart";
import { findInsights } from "./learning/insights";
import { traitKey } from "./learning/learn";
import { useLibrary } from "./library/useLibrary";
import { NO_TWEAK, type SessionPlan } from "./scoring/targets";
import { TRAITS, WORK_TYPES, type PerTrait, type PlannedSong, type ScorableSong, type WorkType } from "./scoring/types";
import { toScorableSongs } from "./scoring/values";
import { newSession, SessionEngine, type SessionSummary, type SessionView } from "./session/engine";
import type { PlayerProblem } from "./session/player";
import { clearSession, loadSession, saveSession, type SavedSession } from "./session/sessionStore";
import { clearStore } from "./storage/db";
import { addRecentPlaylist, forgetLearning, type SetupStep } from "./storage/settings";
import { Header, Nav, SetupStep as StepNumber, type NavPage } from "./ui/Header";
import { ActiveScreen, type ActiveActions } from "./ui/screens/ActiveScreen";
import { BuildingScreen } from "./ui/screens/BuildingScreen";
import { ClientIdScreen } from "./ui/screens/ClientIdScreen";
import { ConnectScreen } from "./ui/screens/ConnectScreen";
import { DoneScreen } from "./ui/screens/DoneScreen";
import { HeadStartScreen } from "./ui/screens/HeadStartScreen";
import { LearnedScreen } from "./ui/screens/LearnedScreen";
import { LevelsScreen, type AllLevels } from "./ui/screens/LevelsScreen";
import type { Moment } from "./ui/screens/LoadingScreen";
import { NewSessionScreen } from "./ui/screens/NewSessionScreen";
import { ProblemScreen, type Problem } from "./ui/screens/ProblemScreen";
import { ReviewScreen } from "./ui/screens/ReviewScreen";
import { SettingsScreen } from "./ui/screens/SettingsScreen";
import { SongsScreen } from "./ui/screens/SongsScreen";
import { WelcomeScreen } from "./ui/screens/WelcomeScreen";

type Screen =
  | Exclude<SetupStep, "done">
  | NavPage
  | "edit levels"
  | "edit songs"
  | "review"
  | "active"
  | "done"
  | { loading: Moment }
  | { problem: Problem };

const TICK_MS = 500;
const NEEDS_SONGS: SetupStep[] = ["songs", "levels", "head start"];

const isLoginProblem = (err: unknown) =>
  err instanceof LoginNeededError || (err instanceof SpotifyApiError && err.status === 401);

// Where to open the app.
function firstScreen(setupStep: SetupStep): Screen {
  if (loginReturn) return { loading: loginReturn.purpose };
  if (setupStep === "done") {
    if (!hasLogin()) return { problem: "login expired" };
    return loadSession() ? "active" : "new session";
  }
  if (!NEEDS_SONGS.includes(setupStep)) return setupStep;
  return hasLogin() ? { loading: "find songs" } : "connect";
}

export default function App() {
  const memory = useMemory();
  const { settings, history, settingsRef, historyRef, changeSettings } = memory;
  const [screen, setScreen] = useState<Screen>(() => firstScreen(settings.setupStep));
  const [isLoggedIn, setIsLoggedIn] = useState(() => !loginReturn && hasLogin());

  const { library, error: libraryError, untickedIds, togglePlaylist, retry, forget } = useLibrary(isLoggedIn);
  const songs = useMemo(() => toScorableSongs(library?.songs ?? []), [library]);
  const songsRef = useRef(songs);
  useEffect(() => {
    songsRef.current = songs;
  }, [songs]);

  const [isBuilding, setIsBuilding] = useState(false);
  const [showBuilding, setShowBuilding] = useState(false);
  const [playlist, setPlaylist] = useState<PlannedSong[]>([]);
  const [view, setView] = useState<SessionView | null>(null);
  const [ending, setEnding] = useState<{ summary: SessionSummary; newInsight: string | null } | null>(null);
  const [headStart, setHeadStart] = useState<{ songs: ScorableSong[]; index: number } | null>(null);
  const [isCleared, setIsCleared] = useState(false); // the Disconnect loading screen's success signal
  const engine = useRef<SessionEngine | null>(null);

  // ---- Problems ----

  const showProblem = useCallback((problem: Problem) => {
    setIsBuilding(false);
    setScreen({ problem });
  }, []);

  const onPlayerProblem = useCallback(
    (problem: PlayerProblem) => {
      if (problem === "premium") showProblem("no premium");
      if (problem === "login") showProblem("login expired");
      // "unsupported" only matters once the user tries to play something, and
      // the loading screen then offers Try again.
    },
    [showProblem],
  );
  const player = usePlayer(isLoggedIn, onPlayerProblem);

  const isFindingSongs = typeof screen === "object" && "loading" in screen && screen.loading === "find songs";
  useEffect(() => {
    if (!libraryError) return;
    if (isLoginProblem(libraryError)) showProblem("login expired");
    else if (isFindingSongs || isBuilding) showProblem("connect failed");
  }, [libraryError, isFindingSongs, isBuilding, showProblem]);

  // ---- Logging in ----

  const [isLoginDone, setIsLoginDone] = useState(false);
  useEffect(() => {
    if (!loginReturn) return;
    // Spotify can finish a login for someone the app isn't set up for, so make one real request too.
    loginReturn.finished
      .then(() => fetchUserId(getAccessToken))
      .then(() => {
        setIsLoggedIn(true);
        setIsLoginDone(true);
      })
      .catch((err) => {
        console.warn("Login failed:", err);
        showProblem("connect failed");
      });
  }, [showProblem]);

  function goToSetup(step: SetupStep) {
    changeSettings((s) => ({ ...s, setupStep: step }));
    if (step === "done") setScreen("new session");
    else if (step === "head start") startHeadStart();
    else setScreen(step);
  }

  function afterLogin() {
    if (settings.setupStep !== "done") {
      if (!NEEDS_SONGS.includes(settings.setupStep)) changeSettings((s) => ({ ...s, setupStep: "songs" }));
      setScreen({ loading: "find songs" });
    } else setScreen(loadSession() ? "active" : "new session");
  }

  function reconnect() {
    void login("reconnect");
  }

  // ---- Setup ----

  function continueSetup() {
    const step = settings.setupStep === "welcome" ? "client id" : settings.setupStep;
    if (step === "done") setScreen("new session");
    else if (!NEEDS_SONGS.includes(step)) goToSetup(step);
    else if (hasLogin()) setScreen({ loading: "find songs" });
    else setScreen("connect");
  }

  function afterFindingSongs() {
    if (settings.setupStep === "head start") startHeadStart();
    else setScreen(settings.setupStep === "levels" ? "levels" : "songs");
  }

  function startHeadStart() {
    const varied = pickVariedSongs(songs, HEAD_START_SONGS);
    if (varied.length === 0) {
      goToSetup("done");
      return;
    }
    setHeadStart({ songs: varied, index: 0 });
    setScreen("head start");
  }

  function answerHeadStart(wouldWork: boolean) {
    if (!headStart) return;
    memory.addPlays([headStartPlay(headStart.songs[headStart.index], wouldWork, Date.now())]);
    if (headStart.index + 1 < headStart.songs.length) setHeadStart({ ...headStart, index: headStart.index + 1 });
    else goToSetup("done");
  }

  function saveLevels(levels: AllLevels) {
    const now = Date.now();
    // Moving a slider is the user saying it themselves, so what was learned about that trait starts over.
    const moved = WORK_TYPES.flatMap((type) =>
      TRAITS.filter((trait) => levels[type][trait] !== settings.levels[type][trait]).map((trait) => traitKey(type, trait)),
    );
    changeSettings((s) => ({
      ...s,
      levels,
      cleared: { ...s.cleared, ...Object.fromEntries(moved.map((key) => [key, now])) },
    }));
  }

  const matchesFor = useCallback(
    (type: WorkType, levels: PerTrait<number>) => findMatches(songs, type, levels),
    [songs],
  );

  // ---- Building a playlist ----

  const plan: SessionPlan = {
    type: settings.lastType,
    focus: settings.focus[settings.lastType],
    levels: settings.levels[settings.lastType],
    tweak: NO_TWEAK,
  };
  const minutes = settings.lastMinutes;

  // Returns false if there aren't enough songs to fill the session.
  function buildNow(): boolean {
    const totalMs = minutes * 60_000;
    const built = makePlaylist(
      songs,
      { plan, totalMs, fromMs: 0, previous: null, usedIds: new Set() },
      historyRef.current,
      settingsRef.current,
    );
    if (totalLength(built) < totalMs) return false;
    changeSettings((s) => addRecentPlaylist(s, built.map((song) => song.id)));
    setPlaylist(built);
    return true;
  }

  // Building waits here until enough songs have loaded. That's usually already the case.
  useEffect(() => {
    if (!isBuilding) return;
    if (!hasLogin()) {
      showProblem("login expired");
      return;
    }
    if (!memory.isLoaded || !library || library.stage === "loading songs") return;
    if (buildNow()) {
      setIsBuilding(false);
      setScreen("review");
    } else if (library.stage === "done") showProblem("too few songs");
    // Runs again as more songs load, and not when settings change halfway through.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isBuilding, library, memory.isLoaded]);

  useEffect(() => {
    if (!isBuilding) return;
    const show = setTimeout(() => setShowBuilding(true), LOADING.showAfterMs);
    return () => {
      clearTimeout(show);
      setShowBuilding(false);
    };
  }, [isBuilding]);

  function regenerate() {
    memory.addPlays(regeneratedPlays(playlist, plan.type, plan.focus, Date.now()));
    if (!buildNow()) showProblem("too few songs");
  }

  // ---- The session ----

  const currentInsights = useCallback(
    () => findInsights(historyRef.current.plays, usualTargets(settingsRef.current), settingsRef.current.cleared, Date.now()),
    [historyRef, settingsRef],
  );

  const createEngine = useCallback(
    (session: SavedSession): SessionEngine | null => {
      if (!player.current) return null;
      const controls = player.current;
      const known = new Set(currentInsights().map((insight) => insight.key));

      const created: SessionEngine = new SessionEngine(session, {
        player: controls,
        buildRest: (request) => makePlaylist(songsRef.current, request, historyRef.current, settingsRef.current),
        record: (play) => memory.addPlays([play]),
        changePlays: memory.changePlays,
        restSong: (id) =>
          changeSettings((s) => ({ ...s, restUntil: { ...s.restUntil, [id]: Date.now() + BORED_REST_MS } })),
        save: saveSession,
        onView: setView,
        onEnd: (ended, summary) => {
          clearSession();
          memory.addSession({
            id: ended.id,
            type: ended.plan.type,
            focus: ended.plan.focus,
            date: Date.now(),
            playedMs: ended.elapsedMs,
            songs: summary.songsPlayed,
            skips: summary.skips,
            counts: ended.elapsedMs >= ended.totalMs * COUNTS_AS_SESSION,
          });
          setEnding({ summary, newInsight: currentInsights().find((insight) => !known.has(insight.key))?.text ?? null });
          setScreen("done");
        },
        onPlaybackError: (err) => {
          console.warn("Playback problem:", err);
          if (isLoginProblem(err)) showProblem("login expired");
          else {
            created.say("Spotify didn’t respond. Press play to try again.");
            created.show();
          }
        },
      });
      controls.onUpdate = (update) => created.onPlayback(update);
      controls.onAutoplayBlocked = () => created.stopWaiting();
      engine.current = created;
      return created;
    },
    // memory's functions never change, but the object holding them does.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [player, currentInsights, changeSettings, showProblem],
  );

  function startSession() {
    player.current?.activate();
    setView(null);
    createEngine(newSession(plan, minutes, playlist, Date.now()))?.start();
    setScreen({ loading: "start session" });
  }

  // Carries on with a session from before a reload.
  useEffect(() => {
    if (screen !== "active" || engine.current || !memory.isLoaded) return;
    const saved = loadSession();
    if (!saved) {
      setScreen("new session");
      return;
    }
    const created = createEngine(saved);
    created?.show();
    // Browsers may refuse to play sound before a click. The session then waits, paused.
    created?.start();
  }, [screen, memory.isLoaded, createEngine]);

  const isRunning = screen === "active" || (typeof screen === "object" && "loading" in screen);
  useEffect(() => {
    if (!isRunning) return;
    const timer = setInterval(() => engine.current?.tick(), TICK_MS);
    return () => clearInterval(timer);
  }, [isRunning]);

  const actions = useMemo<ActiveActions>(
    () => ({
      onTogglePlay: () => {
        player.current?.activate();
        engine.current?.togglePlay();
      },
      onPrevious: () => engine.current?.previous(),
      onSkip: () => engine.current?.skip(),
      onWhy: (reason) => engine.current?.answerWhy(reason),
      onMood: (direction) => engine.current?.changeMood(direction),
      onKeepGoing: () => engine.current?.keepGoing(),
      onExtend: () => engine.current?.extend(),
      onDeclineExtension: () => engine.current?.declineExtension(),
    }),
    [player],
  );

  // ---- Forgetting things ----

  async function resetLearning() {
    await memory.forgetHistory();
    changeSettings(forgetLearning);
  }

  async function disconnect() {
    setIsCleared(false);
    setScreen({ loading: "disconnect" });
    try {
      setIsLoggedIn(false); // also closes the player
      logout();
      clearSession();
      await Promise.all([memory.forgetHistory(), clearStore("features")]);
      changeSettings((s) => ({ ...forgetLearning(s), setupStep: "welcome" }));
      forget();
      setIsCleared(true);
    } catch (err) {
      console.warn("Couldn't clear everything:", err); // the loading screen offers Try again
    }
  }

  // ---- What to show ----

  function goTo(page: NavPage) {
    setIsBuilding(false);
    setScreen(page);
  }

  const setupHeader = (step: number) => (
    <Header onHome={() => setScreen("welcome")}>
      <StepNumber step={step} />
    </Header>
  );
  const appHeader = (current?: NavPage) => (
    <Header onHome={() => goTo("new session")}>
      <Nav current={current} onGo={goTo} />
    </Header>
  );
  const plainHeader = <Header onHome={() => {}} />;

  if (typeof screen === "object" && "problem" in screen) {
    const { problem } = screen;
    const onMain = {
      "too few songs": () => setScreen("edit songs"),
      "login expired": reconnect,
      "no premium": () => void login("connect", true),
      "connect failed": () => setScreen("connect"),
    }[problem];
    return (
      <ProblemScreen
        header={problem === "too few songs" || problem === "login expired" ? appHeader() : plainHeader}
        problem={problem}
        onMain={onMain}
        onOther={() => setScreen(problem === "too few songs" ? "new session" : "client id")}
      />
    );
  }

  if (typeof screen === "object") {
    const { loading } = screen;
    const purpose = loading === "reconnect" ? "reconnect" : "connect";
    const steps: Record<Moment, { isDone: boolean; onNext: () => void; onRetry: () => void; onBack: () => void }> = {
      connect: {
        isDone: isLoginDone,
        onNext: afterLogin,
        onRetry: () => void login(purpose),
        onBack: () => setScreen("connect"),
      },
      reconnect: {
        isDone: isLoginDone,
        onNext: afterLogin,
        onRetry: () => void login(purpose),
        onBack: () => showProblem("login expired"),
      },
      "find songs": {
        isDone: library !== null && library.stage !== "loading songs",
        onNext: afterFindingSongs,
        onRetry: retry,
        onBack: () => setScreen("connect"),
      },
      "start session": {
        isDone: view?.isPlaying ?? false,
        onNext: () => setScreen("active"),
        onRetry: startSession,
        onBack: () => {
          engine.current?.discard();
          engine.current = null;
          clearSession();
          setScreen("review");
        },
      },
      disconnect: {
        isDone: isCleared,
        onNext: () => setScreen("welcome"),
        onRetry: () => void disconnect(),
        onBack: () => setScreen("settings"),
      },
    };
    return <LoadingGate key={loading} header={plainHeader} moment={loading} {...steps[loading]} />;
  }

  if (showBuilding) {
    const progress = library && library.counts.total > 0 ? library.counts.withData / library.counts.total : 0;
    return <BuildingScreen header={appHeader()} plan={plan} progress={progress} />;
  }

  switch (screen) {
    case "welcome":
      return <WelcomeScreen onStart={continueSetup} />;

    case "client id":
      return (
        <ClientIdScreen
          header={setupHeader(1)}
          redirectUri={getRedirectUri()}
          savedClientId={getClientId() ?? ""}
          onSave={(clientId) => {
            setClientId(clientId);
            if (settings.setupStep === "done") setScreen("connect");
            else goToSetup("connect");
          }}
        />
      );

    case "connect":
      return <ConnectScreen header={setupHeader(2)} onConnect={() => void login("connect")} />;

    case "songs":
    case "edit songs": {
      if (!library) return null;
      const isSetup = screen === "songs";
      return (
        <SongsScreen
          header={isSetup ? setupHeader(3) : appHeader("settings")}
          library={library}
          untickedIds={untickedIds}
          canContinue={!isSetup || totalLength(songs) >= SESSION_MINUTES.needToContinueSetup * 60_000}
          onToggle={togglePlaylist}
          onRetry={retry}
          onContinue={() => (isSetup ? goToSetup("levels") : setScreen("settings"))}
        />
      );
    }

    case "levels":
    case "edit levels": {
      const isSetup = screen === "levels";
      const leave = () => (isSetup ? goToSetup("head start") : setScreen("settings"));
      return (
        <LevelsScreen
          header={isSetup ? setupHeader(4) : appHeader("settings")}
          savedLevels={settings.levels}
          findMatches={matchesFor}
          onSave={(levels) => {
            saveLevels(levels);
            leave();
          }}
          onSkip={leave}
        />
      );
    }

    case "head start":
      return (
        headStart && (
          <HeadStartScreen
            header={setupHeader(5)}
            song={headStart.songs[headStart.index]}
            number={headStart.index + 1}
            total={headStart.songs.length}
            onAnswer={answerHeadStart}
            onSkip={() => goToSetup("done")}
          />
        )
      );

    case "new session":
      return (
        <NewSessionScreen
          header={appHeader("new session")}
          plan={plan}
          minutes={minutes}
          onType={(type) => changeSettings((s) => ({ ...s, lastType: type }))}
          onFocus={(focus) => changeSettings((s) => ({ ...s, focus: { ...s.focus, [s.lastType]: focus } }))}
          onMinutes={(lastMinutes) => changeSettings((s) => ({ ...s, lastMinutes }))}
          onBuild={() => setIsBuilding(true)}
        />
      );

    case "review":
      return (
        <ReviewScreen
          header={appHeader()}
          plan={plan}
          minutes={minutes}
          songs={playlist}
          onStart={startSession}
          onRegenerate={regenerate}
          onBack={() => setScreen("new session")}
        />
      );

    case "active":
      return (
        view && (
          <ActiveScreen
            header={
              <Header onHome={() => {}}>
                <button type="button" className="end-session" onClick={() => engine.current?.end(false)}>
                  End session
                </button>
              </Header>
            }
            view={view}
            actions={actions}
          />
        )
      );

    case "done":
      return (
        ending && (
          <DoneScreen
            header={appHeader()}
            summary={ending.summary}
            newInsight={ending.newInsight}
            onNewSession={() => setScreen("new session")}
            onLearned={() => setScreen("learned")}
          />
        )
      );

    case "learned":
      return (
        <LearnedScreen
          header={appHeader("learned")}
          insights={findInsights(history.plays, usualTargets(settings), settings.cleared, Date.now())}
          skipsPerSession={history.sessions.filter((session) => session.counts).map((session) => session.skips)}
          onUndo={(key) => changeSettings((s) => ({ ...s, cleared: { ...s.cleared, [key]: Date.now() } }))}
          onReset={() => void resetLearning()}
        />
      );

    case "settings":
      return (
        <SettingsScreen
          header={appHeader("settings")}
          levels={settings.levels}
          library={library}
          untickedIds={untickedIds}
          onEditLevels={() => setScreen("edit levels")}
          onChoosePlaylists={() => setScreen("edit songs")}
          onRetry={retry}
          onReconnect={reconnect}
          onDisconnect={() => void disconnect()}
        />
      );
  }
}
