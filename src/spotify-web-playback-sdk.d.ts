// Types for the parts of the Spotify Web Playback SDK this app uses. The SDK
// ships none of its own, and this avoids a dependency for a handful of members.
declare namespace Spotify {
  interface PlayerInit {
    name: string;
    getOAuthToken: (cb: (token: string) => void) => void;
    volume?: number;
  }

  interface PlaybackTrack {
    id: string | null;
    linked_from?: { id: string | null }; // the song that was asked for, when Spotify plays another copy of it
  }

  interface PlaybackState {
    paused: boolean;
    position: number;
    duration: number;
    track_window: { current_track: PlaybackTrack | null };
  }

  interface Player {
    connect(): Promise<boolean>;
    disconnect(): void;
    activateElement(): Promise<void>;
    pause(): Promise<void>;
    resume(): Promise<void>;
    seek(positionMs: number): Promise<void>;
    nextTrack(): Promise<void>;
    addListener(event: "ready" | "not_ready", cb: (data: { device_id: string }) => void): void;
    addListener(event: "player_state_changed", cb: (state: PlaybackState | null) => void): void;
    addListener(event: "autoplay_failed", cb: () => void): void;
    addListener(
      event: "initialization_error" | "authentication_error" | "account_error" | "playback_error",
      cb: (data: { message: string }) => void,
    ): void;
  }

  const Player: {
    new (init: PlayerInit): Player;
  };
}

interface Window {
  onSpotifyWebPlaybackSDKReady: () => void;
  Spotify: typeof Spotify;
}
