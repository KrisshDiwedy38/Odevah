import {
  COUNTS_AS_SESSION,
  EARLY_SKIP_MS,
  FINISHED_AT,
  PROMPT_SECONDS,
  QUEUE_NEXT_BEFORE_END_MS,
  SESSION_MINUTES,
  SKIPS_BEFORE_ASKING,
  TWEAK_STEP,
} from "../config";
import type { Play, PlayResult, SkipReason } from "../learning/types";
import type { SessionPlan } from "../scoring/targets";
import { FOCUSES, type PlannedSong, type ScorableSong } from "../scoring/types";
import { currentPhase, EXTENSION_PROMPT_AT, type Phase } from "./phase";
import type { PlaybackUpdate, PlayerControls } from "./player";
import type { SavedSession } from "./sessionStore";

export type Prompt = "switch" | "extend" | "why";

// What the Active session screen shows.
export interface SessionView {
  plan: SessionPlan;
  song: PlannedSong;
  isPlaying: boolean;
  remainingSeconds: number;
  progress: number; // 0 to 1
  phase: Phase;
  prompt: Prompt | null;
  note: string | null;
}

export interface SessionSummary {
  minutes: number;
  songsPlayed: number;
  skips: number;
  songs: { energy: number; durationMs: number; isSkipped: boolean }[];
}

export interface RestRequest {
  plan: SessionPlan;
  totalMs: number;
  fromMs: number;
  previous: ScorableSong | null;
  usedIds: Set<string>;
}

// Everything the session needs from the rest of the app.
export interface SessionHooks {
  player: PlayerControls;
  buildRest: (request: RestRequest) => PlannedSong[];
  record: (play: Play) => void;
  changePlays: (ids: string[], change: Partial<Play>) => void;
  restSong: (songId: string) => void;
  save: (session: SavedSession) => void;
  onView: (view: SessionView) => void;
  onEnd: (session: SavedSession, summary: SessionSummary) => void;
  onPlaybackError: (error: unknown) => void;
}

const SAVE_EVERY_MS = 5000;
// If the computer sleeps, the first tick after waking would otherwise count all of that as listening.
const LONGEST_TICK_MS = 65_000;
const STUCK_AFTER_MS = 2500;
const NO_ANSWER_AFTER_MS = 10_000;
// Not worth starting another song for. The session just ends this much early.
const SMALLEST_GAP_MS = 5000;

export function newSession(plan: SessionPlan, minutes: number, songs: PlannedSong[], now: number): SavedSession {
  return {
    id: crypto.randomUUID(),
    plan,
    plannedMs: minutes * 60_000,
    totalMs: minutes * 60_000,
    elapsedMs: 0,
    songs,
    index: 0,
    positionMs: 0,
    outcomes: {},
    usedIds: songs.map((song) => song.id),
    isReplay: false,
    skipsInARow: [],
    isExtensionDeclined: false,
    savedAt: now,
  };
}

// Runs one session: which song is on, the clock, skips and prompts.
//
// Spotify is only ever told about one song at a time. The next one is queued
// 15 seconds before the end, so songs still flow into each other, but the rest
// of the playlist can change at any moment without touching the music.
export class SessionEngine {
  private isPlaying = false;
  private trackId: string | null = null; // what Spotify is really playing
  private pending: { index: number; oldTrackId: string | null; since: number } | null = null; // asked for, not heard back yet
  private queuedIndex: number | null = null;
  private durationMs: number;
  private position: { ms: number; at: number };
  private endedAt: number | null = null; // the song finished and nothing has followed it yet
  private why: { playId: string; songId: string; until: number } | null = null;
  private note: { text: string; until: number } | null = null;
  private lastTick: number;
  private lastSave = 0;
  private hasEnded = false;
  private session: SavedSession;
  private readonly hooks: SessionHooks;
  private readonly now: () => number;

  constructor(session: SavedSession, hooks: SessionHooks, now: () => number = Date.now) {
    this.session = session;
    this.hooks = hooks;
    this.now = now;
    this.durationMs = this.song.durationMs;
    this.position = { ms: session.positionMs, at: now() };
    this.lastTick = now();
  }

  private get song(): PlannedSong {
    return this.session.songs[this.session.index];
  }

  private get remainingMs(): number {
    return Math.max(0, this.session.totalMs - this.session.elapsedMs);
  }

  // Spotify only reports the position when something changes, so work it out in between.
  private currentPosition(): number {
    const moved = this.isPlaying ? this.now() - this.position.at : 0;
    return Math.min(this.durationMs, this.position.ms + moved);
  }

  // ---- What the user does ----

  start(): void {
    void this.playIndex(this.session.index, this.session.positionMs);
  }

  togglePlay(): void {
    if (this.pending) {
      if (!this.isPlaying) this.start();
      return;
    }
    if (this.trackId === null) this.start(); // after a reload Spotify has nothing loaded yet
    else if (this.isPlaying) this.run(this.hooks.player.pause());
    else this.run(this.hooks.player.resume());
  }

  skip(): void {
    if (this.pending) return;
    this.leaveSong(this.currentPosition());
    const next = this.session.index + 1;
    this.coverRemainingTime(next);
    if (next >= this.session.songs.length) {
      this.end(true); // the library has nothing left to play
      return;
    }
    // If the next song is already in Spotify's queue, playing it directly would leave a copy behind.
    if (this.queuedIndex === next) {
      this.moveTo(next, 0);
      this.pending = { index: next, oldTrackId: this.trackId, since: this.now() };
      this.run(this.hooks.player.next());
    } else void this.playIndex(next, 0);
    this.show();
  }

  previous(): void {
    if (this.pending) return;
    this.why = null;
    if (this.session.index === 0) {
      this.position = { ms: 0, at: this.now() };
      this.run(this.hooks.player.seek(0));
      return;
    }
    const back = this.session.index - 1;
    const wasHeard = this.session.outcomes[back] === "played";
    this.session = { ...this.session, isReplay: wasHeard };
    void this.playIndex(back, 0);
  }

  answerWhy(reason: SkipReason): void {
    if (!this.why) return;
    const { playId, songId } = this.why;
    this.why = null;
    this.hooks.changePlays([playId], { reason });
    if (reason === "too loud") {
      this.changeTweak({ energy: TWEAK_STEP.tooLoud });
      this.say("Got it. Quieter songs from here.");
    } else if (reason === "lyrics") {
      this.changeTweak({ vocals: TWEAK_STEP.lyrics });
      this.say("Got it. Fewer vocals from here.");
    } else if (reason === "bored") {
      this.hooks.restSong(songId);
      this.say("Resting that one for a month.");
    } else {
      this.session = { ...this.session, skipsInARow: this.session.skipsInARow.filter((id) => id !== playId) };
      this.say("No problem. That skip won’t count.");
    }
    this.show();
  }

  // Livelier or calmer: one focus step, or an energy change if there's no step left.
  changeMood(direction: "livelier" | "calmer"): void {
    const step = direction === "livelier" ? 1 : -1;
    const { plan, index } = this.session;
    const nextFocus = FOCUSES[FOCUSES.indexOf(plan.focus) + step];
    const newPlan: SessionPlan =
      plan.type !== "Background" && nextFocus
        ? { ...plan, focus: nextFocus }
        : { ...plan, tweak: { ...plan.tweak, energy: plan.tweak.energy + step * TWEAK_STEP.livelier } };

    this.hooks.changePlays(this.session.skipsInARow, { ignored: true });
    this.why = null;
    // The song that just came on was picked for the old mood, so it goes too.
    this.session = { ...this.session, plan: newPlan, skipsInARow: [], songs: this.session.songs.slice(0, index) };
    this.coverRemainingTime(index);
    if (index >= this.session.songs.length) {
      this.end(true);
      return;
    }
    void this.playIndex(index, 0);
    this.say("Switched. The rest of your playlist is being rebuilt, and those skips won’t count.");
    this.show();
  }

  keepGoing(): void {
    this.why = null;
    this.session = { ...this.session, skipsInARow: [] };
    this.show();
  }

  extend(): void {
    this.session = { ...this.session, totalMs: this.session.totalMs + SESSION_MINUTES.extension * 60_000 };
    this.coverRemainingTime(this.session.index + 1);
    this.say(`Added ${SESSION_MINUTES.extension} minutes.`);
    this.show();
  }

  declineExtension(): void {
    this.session = { ...this.session, isExtensionDeclined: true };
    this.show();
  }

  // ---- What Spotify reports ----

  onPlayback(update: PlaybackUpdate): void {
    if (this.hasEnded) return;

    if (this.pending) {
      const wanted = this.session.songs[this.pending.index].id;
      const isWanted = update.trackId === wanted || update.askedForId === wanted;
      // Spotify sometimes plays another copy without saying which song it stands for.
      const isSomethingNew = update.trackId !== this.pending.oldTrackId && !update.isPaused;
      if (!isWanted && !isSomethingNew) return; // still about the song before
      this.pending = null;
      this.trackId = update.trackId;
    } else if (this.trackId === null) {
      return; // left over from before this session
    } else if (update.trackId !== this.trackId) {
      this.onNewTrack(update);
      return;
    } else if (this.hasSongEnded(update)) {
      this.onSongEnded();
      return;
    }

    this.applyUpdate(update);
  }

  private applyUpdate(update: PlaybackUpdate): void {
    this.isPlaying = !update.isPaused;
    this.durationMs = update.durationMs || this.song.durationMs;
    this.position = { ms: update.positionMs, at: this.now() };
    this.endedAt = null;
    this.saveNow();
    this.show();
  }

  // At the end of a song with nothing after it, Spotify reports it as paused at 0.
  private hasSongEnded(update: PlaybackUpdate): boolean {
    return (
      update.isPaused &&
      update.positionMs === 0 &&
      this.isPlaying &&
      this.durationMs - this.currentPosition() < STUCK_AFTER_MS
    );
  }

  private onSongEnded(): void {
    if (this.queuedIndex !== null) {
      this.endedAt = this.now(); // the queued song should follow. tick() steps in if it doesn't
      return;
    }
    this.leaveSong(this.durationMs);
    this.playNext();
  }

  // The song changed without this app asking: the queued one started, or the user pressed a media key.
  private onNewTrack(update: PlaybackUpdate): void {
    this.leaveSong(this.endedAt === null ? this.currentPosition() : this.durationMs);
    if (this.queuedIndex === null) {
      this.playNext(); // Spotify picked something of its own
      return;
    }
    this.moveTo(this.queuedIndex, update.positionMs);
    this.trackId = update.trackId;
    this.applyUpdate(update);
  }

  // The song that was asked for isn't going to start by itself, so go back to paused.
  stopWaiting(): void {
    this.pending = null;
    this.trackId = null; // makes Play ask for this song again instead of resuming the last one
    this.isPlaying = false;
    this.position = { ms: this.session.positionMs, at: this.now() };
    this.show();
  }

  // ---- The clock ----

  // Call about twice a second.
  tick(): void {
    if (this.hasEnded) return;
    const now = this.now();
    const passed = Math.min(LONGEST_TICK_MS, now - this.lastTick);
    this.lastTick = now;

    if (this.isPlaying && !this.pending) {
      this.session = { ...this.session, elapsedMs: this.session.elapsedMs + passed };
      if (this.remainingMs === 0) {
        this.end(true);
        return;
      }
      this.queueNextIfDue();
    }
    if (this.pending && now - this.pending.since > NO_ANSWER_AFTER_MS) this.stopWaiting();
    if (this.endedAt !== null && now - this.endedAt > STUCK_AFTER_MS) {
      this.leaveSong(this.durationMs);
      this.playNext();
    }
    if (this.why && now > this.why.until) this.why = null;
    if (this.note && now > this.note.until) this.note = null;
    if (now - this.lastSave > SAVE_EVERY_MS) this.saveNow();
    this.show();
  }

  private queueNextIfDue(): void {
    const next = this.session.index + 1;
    const isDue = this.durationMs - this.currentPosition() < QUEUE_NEXT_BEFORE_END_MS;
    if (!isDue || this.queuedIndex !== null) return;
    this.coverRemainingTime(next);
    if (next >= this.session.songs.length) return;
    this.queuedIndex = next;
    // If this fails the song simply ends, and onSongEnded starts the next one.
    this.hooks.player.queue(this.session.songs[next].id).catch(() => {
      if (this.queuedIndex === next) this.queuedIndex = null;
    });
  }

  // ---- Moving between songs ----

  private moveTo(index: number, positionMs: number): void {
    this.session = { ...this.session, index, positionMs };
    this.durationMs = this.song.durationMs;
    this.position = { ms: positionMs, at: this.now() };
    this.queuedIndex = null;
    this.endedAt = null;
  }

  private async playIndex(index: number, positionMs: number): Promise<void> {
    this.moveTo(index, positionMs);
    const request = { index, oldTrackId: this.trackId, since: this.now() };
    this.pending = request;
    this.show();
    try {
      await this.hooks.player.play(this.song.id, positionMs);
    } catch (err) {
      if (this.pending !== request || this.hasEnded) return;
      this.stopWaiting();
      this.hooks.onPlaybackError(err);
    }
  }

  private playNext(): void {
    const next = this.session.index + 1;
    this.coverRemainingTime(next);
    if (next < this.session.songs.length) void this.playIndex(next, 0);
    else this.end(true);
  }

  // Adds songs until the list from `from` onwards fills the rest of the session. Skips use songs up.
  private coverRemainingTime(from: number): void {
    const { songs, index, elapsedMs, totalMs, plan, usedIds } = this.session;
    const isCurrentStaying = from > index && !this.session.outcomes[index];
    const leftOfCurrent = isCurrentStaying ? this.durationMs - this.currentPosition() : 0;
    const coveredMs = songs.slice(from).reduce((sum, song) => sum + song.durationMs, leftOfCurrent);
    const fromMs = elapsedMs + coveredMs;
    if (totalMs - fromMs < SMALLEST_GAP_MS) return;

    const added = this.hooks.buildRest({
      plan,
      totalMs,
      fromMs,
      previous: songs[songs.length - 1] ?? null,
      usedIds: new Set(usedIds),
    });
    this.session = {
      ...this.session,
      songs: [...songs, ...added],
      usedIds: [...usedIds, ...added.map((song) => song.id)],
    };
  }

  private changeTweak(change: { energy?: number; vocals?: number }): void {
    const { plan, songs, index } = this.session;
    const tweak = { energy: plan.tweak.energy + (change.energy ?? 0), vocals: plan.tweak.vocals + (change.vocals ?? 0) };
    // A song Spotify already has queued can't be taken back, so it stays.
    const keep = (this.queuedIndex ?? index) + 1;
    const dropped = new Set(songs.slice(keep).map((song) => song.id));
    this.session = {
      ...this.session,
      plan: { ...plan, tweak },
      songs: songs.slice(0, keep),
      usedIds: this.session.usedIds.filter((id) => !dropped.has(id)),
    };
    this.coverRemainingTime(index + 1);
  }

  // Works out how the current song went and records it.
  private leaveSong(positionMs: number): void {
    const isFinished = positionMs >= this.durationMs * FINISHED_AT;
    if (isFinished) {
      this.recordPlay(this.session.isReplay ? "replayed" : "finished", positionMs);
      this.session = { ...this.session, skipsInARow: [] };
      this.why = null;
    } else {
      const play = this.recordPlay(positionMs < EARLY_SKIP_MS ? "skipped early" : "skipped", positionMs);
      this.session = { ...this.session, skipsInARow: [...this.session.skipsInARow, play.id] };
      this.why = { playId: play.id, songId: play.songId, until: this.now() + PROMPT_SECONDS * 1000 };
      this.note = null;
    }
    this.session = {
      ...this.session,
      isReplay: false,
      outcomes: { ...this.session.outcomes, [this.session.index]: isFinished ? "played" : "skipped" },
    };
  }

  private recordPlay(result: PlayResult, listenedMs: number): Play {
    const { song } = this;
    const play: Play = {
      id: crypto.randomUUID(),
      sessionId: this.session.id,
      songId: song.id,
      name: song.name,
      artists: song.artists,
      values: song.values,
      targets: song.targets,
      type: this.session.plan.type,
      focus: this.session.plan.focus,
      point: song.point,
      startingScore: song.startingScore,
      learnedScore: song.learnedScore,
      listenedMs: Math.round(listenedMs),
      result,
      reason: null,
      ignored: false,
      isTest: song.isTest,
      date: this.now(),
    };
    this.hooks.record(play);
    return play;
  }

  // ---- Ending ----

  // `isComplete` is false when the user ends it early.
  end(isComplete: boolean): void {
    if (this.hasEnded) return;
    this.hasEnded = true;
    this.run(this.hooks.player.pause());

    // The song that was cut off taught us nothing, but it was heard.
    const position = this.currentPosition();
    if (!this.session.outcomes[this.session.index] && position >= EARLY_SKIP_MS) {
      const isFinished = position >= this.durationMs * FINISHED_AT;
      this.recordPlay(isFinished ? "finished" : "cancelled", position);
      this.session = { ...this.session, outcomes: { ...this.session.outcomes, [this.session.index]: "played" } };
    }
    if (isComplete) this.session = { ...this.session, elapsedMs: Math.min(this.session.elapsedMs, this.session.totalMs) };
    this.hooks.onEnd(this.session, summarize(this.session));
  }

  // Stops without recording anything, for a session that never got going.
  discard(): void {
    this.hasEnded = true;
    this.run(this.hooks.player.pause());
  }

  // ---- Telling the rest of the app ----

  private run(action: Promise<void>): void {
    action.catch((err) => {
      if (!this.hasEnded) this.hooks.onPlaybackError(err);
    });
  }

  say(text: string): void {
    this.note = { text, until: this.now() + PROMPT_SECONDS * 1000 };
  }

  private saveNow(): void {
    this.lastSave = this.now();
    this.session = { ...this.session, positionMs: this.currentPosition(), savedAt: this.now() };
    this.hooks.save(this.session);
  }

  // Only one prompt at a time, most important first.
  private currentPrompt(progress: number): Prompt | null {
    if (this.session.skipsInARow.length >= SKIPS_BEFORE_ASKING) return "switch";
    if (progress >= EXTENSION_PROMPT_AT && !this.session.isExtensionDeclined) return "extend";
    return this.why ? "why" : null;
  }

  show(): void {
    if (this.hasEnded) return;
    const progress = this.session.elapsedMs / this.session.totalMs;
    const prompt = this.currentPrompt(progress);
    this.hooks.onView({
      plan: this.session.plan,
      song: this.song,
      isPlaying: this.isPlaying,
      remainingSeconds: Math.ceil(this.remainingMs / 1000),
      progress,
      phase: currentPhase(progress),
      prompt,
      note: prompt === null ? (this.note?.text ?? null) : null,
    });
  }
}

// Whether enough was played for the skips to mean something. Goes by the length
// picked at the start, so adding time can't stop a session from counting.
export function countsAsSession(session: SavedSession): boolean {
  return session.elapsedMs >= session.plannedMs * COUNTS_AS_SESSION;
}

export function summarize(session: SavedSession): SessionSummary {
  const heard = Object.entries(session.outcomes).map(([index, outcome]) => ({
    energy: session.songs[Number(index)].values.energy ?? session.songs[Number(index)].targets.energy,
    durationMs: session.songs[Number(index)].durationMs,
    isSkipped: outcome === "skipped",
  }));
  const skips = heard.filter((song) => song.isSkipped).length;
  return {
    minutes: Math.round(session.elapsedMs / 60_000),
    songsPlayed: heard.length - skips,
    skips,
    songs: heard,
  };
}
