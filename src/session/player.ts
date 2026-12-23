import { playTrack, queueTrack, SpotifyApiError } from "../api/spotify";
import { getAccessToken, LoginNeededError } from "../auth/spotifyAuth";

export interface PlaybackUpdate {
  trackId: string;
  askedForId: string | null; // differs from trackId when Spotify plays another copy of the song
  isPaused: boolean;
  positionMs: number;
  durationMs: number;
}

// What the session needs from a player. Kept separate so tests can use a fake one.
export interface PlayerControls {
  play(songId: string, positionMs: number): Promise<void>;
  queue(songId: string): Promise<void>;
  next(): Promise<void>;
  pause(): Promise<void>;
  resume(): Promise<void>;
  seek(positionMs: number): Promise<void>;
}

export type PlayerProblem = "login" | "premium" | "unsupported";

const DEVICE_WAIT_TRIES = 6;
const DEVICE_WAIT_MS = 500;

let sdkPromise: Promise<typeof Spotify> | null = null;

function loadSdk(): Promise<typeof Spotify> {
  sdkPromise ??= new Promise((resolve, reject) => {
    window.onSpotifyWebPlaybackSDKReady = () => resolve(window.Spotify);
    const script = document.createElement("script");
    script.src = "https://sdk.scdn.co/spotify-player.js";
    script.onerror = () => {
      sdkPromise = null; // so the next attempt loads it again
      script.remove();
      reject(new Error("Couldn't load Spotify's player"));
    };
    document.head.appendChild(script);
  });
  return sdkPromise;
}

// Plays music inside this tab with Spotify's Web Playback SDK. Closing the tab stops it.
export class SpotifyPlayer implements PlayerControls {
  onUpdate: (update: PlaybackUpdate) => void = () => {};
  onProblem: (problem: PlayerProblem) => void = () => {};
  onAutoplayBlocked: () => void = () => {};

  private player: Spotify.Player | null = null;
  private deviceId: string | null = null;
  private deviceWaiters: ((id: string) => void)[] = [];
  private isClosed = false;
  private connecting: Promise<void> | null = null;

  // Safe to call again: it only starts over if the last attempt failed.
  connect(): Promise<void> {
    this.connecting ??= this.open().catch((err) => {
      this.connecting = null;
      throw err;
    });
    return this.connecting;
  }

  private async open(): Promise<void> {
    const sdk = await loadSdk();
    if (this.isClosed) return;

    const player = new sdk.Player({
      name: "Odevah",
      volume: 1,
      // The SDK asks again whenever its token runs out.
      getOAuthToken: (give) => {
        getAccessToken()
          .then(give)
          .catch((err) => {
            if (err instanceof LoginNeededError) this.onProblem("login");
          });
      },
    });
    this.player = player;

    player.addListener("ready", ({ device_id }) => {
      this.deviceId = device_id;
      for (const resolve of this.deviceWaiters.splice(0)) resolve(device_id);
    });
    player.addListener("not_ready", () => (this.deviceId = null));
    player.addListener("authentication_error", () => this.onProblem("login"));
    player.addListener("account_error", () => this.onProblem("premium"));
    player.addListener("initialization_error", () => this.onProblem("unsupported"));
    player.addListener("autoplay_failed", () => this.onAutoplayBlocked());
    player.addListener("player_state_changed", (state) => {
      const track = state?.track_window.current_track;
      if (!state || !track?.id) return;
      this.onUpdate({
        trackId: track.id,
        askedForId: track.linked_from?.id ?? null,
        isPaused: state.paused,
        positionMs: state.position,
        durationMs: state.duration,
      });
    });
    await player.connect();
  }

  close(): void {
    this.isClosed = true;
    this.player?.disconnect();
  }

  // Browsers only allow sound after a click, so call this straight from the click handler.
  activate(): void {
    void this.player?.activateElement();
  }

  private async getDevice(): Promise<string> {
    await this.connect();
    if (this.deviceId) return this.deviceId;
    return new Promise((resolve) => this.deviceWaiters.push(resolve));
  }

  // The SDK can say it's ready slightly before the rest of Spotify knows about
  // this device, so the first request can 404 and work a moment later.
  async play(songId: string, positionMs: number): Promise<void> {
    for (let attempt = 1; ; attempt++) {
      try {
        return await playTrack(getAccessToken, await this.getDevice(), songId, positionMs);
      } catch (err) {
        const isDeviceMissing = err instanceof SpotifyApiError && err.status === 404;
        if (!isDeviceMissing || attempt === DEVICE_WAIT_TRIES) throw err;
        await new Promise((resolve) => setTimeout(resolve, DEVICE_WAIT_MS));
      }
    }
  }

  async queue(songId: string): Promise<void> {
    await queueTrack(getAccessToken, await this.getDevice(), songId);
  }

  async next(): Promise<void> {
    await this.player?.nextTrack();
  }

  async pause(): Promise<void> {
    await this.player?.pause();
  }

  async resume(): Promise<void> {
    await this.player?.resume();
  }

  async seek(positionMs: number): Promise<void> {
    await this.player?.seek(positionMs);
  }
}
