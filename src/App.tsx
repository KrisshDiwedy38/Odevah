import { useEffect, useMemo, useState } from "react";
import { getClientId, getValidAccessToken, handleRedirectCallback, login } from "./auth/spotifyAuth";
import type { LibrarySong } from "./library/loadLibrary";
import { useLibrary } from "./library/useLibrary";
import { buildArc, type ArcTrack } from "./session/arc";
import { endTimestamp } from "./session/countdown";
import { clearSession, loadSession, saveSession } from "./session/sessionStore";
import { ActiveSession } from "./ui/ActiveSession";
import { Connect } from "./ui/Connect";
import { LibraryPanel } from "./ui/LibraryPanel";
import { Onboarding } from "./ui/Onboarding";
import { Review } from "./ui/Review";
import { SessionSetup } from "./ui/SessionSetup";
import { Shell } from "./ui/Shell";

type SessionRequest = { durationMinutes: number; workType: string };
type Session = SessionRequest & { endAt: number; arc: ArcTrack[]; extensionPool: ArcTrack[] };

function shuffle<T>(items: T[]): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

// buildArc only understands BPM for now, so songs without one can't be picked yet.
function toArcTracks(songs: LibrarySong[]): ArcTrack[] {
  return songs.flatMap(({ id, name, artists, durationMs, features }) =>
    features?.tempo ? [{ id, name, artists, durationMs, tempo: features.tempo }] : [],
  );
}

function App() {
  const [clientId, setClientIdState] = useState<string | null>(null);
  const [accessToken, setAccessToken] = useState<string | null>(null);
  const [ready, setReady] = useState(false);

  const { library, error: libraryError, untickedIds, togglePlaylist } = useLibrary(accessToken);
  const pool = useMemo(() => toArcTracks(library?.songs ?? []), [library]);

  const [request, setRequest] = useState<SessionRequest | null>(null);
  const [arc, setArc] = useState<ArcTrack[] | null>(null);
  const [extensionPool, setExtensionPool] = useState<ArcTrack[]>([]);

  const [session, setSession] = useState<Session | null>(() => loadSession());

  useEffect(() => {
    if (session) saveSession(session);
    else clearSession();
  }, [session]);

  useEffect(() => {
    handleRedirectCallback()
      .catch(() => undefined)
      .finally(async () => {
        setClientIdState(getClientId());
        setAccessToken(await getValidAccessToken());
        setReady(true);
      });
  }, []);

  // Uses the songs already in memory, so regenerating never calls ReccoBeats again.
  function generate(req: SessionRequest) {
    const newArc = buildArc(shuffle(pool), req.durationMinutes);
    const usedIds = new Set(newArc.map((t) => t.id));
    setRequest(req);
    setArc(newArc);
    setExtensionPool(pool.filter((t) => !usedIds.has(t.id)));
  }

  function backToSetup() {
    setRequest(null);
    setArc(null);
  }

  if (!ready) return null;

  if (!clientId) {
    return (
      <Shell>
        <Onboarding onSaved={() => setClientIdState(getClientId())} />
      </Shell>
    );
  }

  if (!accessToken) {
    return (
      <Shell>
        <Connect onConnect={() => login()} />
      </Shell>
    );
  }

  if (session) {
    return (
      <Shell>
        <ActiveSession
          accessToken={accessToken}
          arc={session.arc}
          extensionPool={session.extensionPool}
          durationMinutes={session.durationMinutes}
          workType={session.workType}
          endAt={session.endAt}
          onEndAtChange={(newEndAt) => setSession((prev) => prev && { ...prev, endAt: newEndAt })}
          onCancel={() => setSession(null)}
        />
      </Shell>
    );
  }

  if (arc && request) {
    return (
      <Shell>
        <Review
          arc={arc}
          onAccept={() => {
            setSession({ ...request, endAt: endTimestamp(request.durationMinutes), arc, extensionPool });
            setArc(null);
            setRequest(null);
          }}
          onRegenerate={() => generate(request)}
          onBack={backToSetup}
        />
      </Shell>
    );
  }

  return (
    <Shell>
      <SessionSetup
        songsReady={pool.length}
        stillLoading={library?.stage !== "done"}
        onStart={(durationMinutes, workType) => generate({ durationMinutes, workType })}
      >
        <LibraryPanel
          library={library}
          error={libraryError}
          untickedIds={untickedIds}
          onTogglePlaylist={togglePlaylist}
        />
      </SessionSetup>
    </Shell>
  );
}

export default App;
