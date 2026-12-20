import type { IFramePlayer } from "./youtube-api";
import type { VideoSegment } from "./youtube";

export type DialogueGate = VideoSegment & { id: string };

export type LessonTimeline = {
  key: number;
  startMs: number;
  gate: DialogueGate | null;
};

export type LessonPlaybackState = {
  phase: "ready" | "starting" | "playing" | "paused" | "waiting" | "ended" | "stalled";
  answerId: string | null;
};

const UNSTARTED = -1;
const PLAYING = 1;
const PAUSED = 2;
const ENDED = 0;
const START_TIMEOUT_MS = 8000;
const POSITION_TOLERANCE_MS = 100;

/** Owns the lesson cursor. The video stays unbounded and only explicit replay or navigation seeks. */
export class LessonPlayback {
  private gate: DialogueGate | null = null;
  private checkpoint: number | null = null;
  private positioned = false;
  private loaded = false;
  private originMs = 0;
  private replay: { clip: DialogueGate; returnMs: number } | null = null;
  private restoreMs: number | null = null;
  private pending: { since: number; startMs?: number } | null = null;
  private pauseRequested = false;
  private phase: LessonPlaybackState["phase"] = "ready";

  constructor(private readonly player: IFramePlayer, private readonly videoId: string) {}

  get state(): LessonPlaybackState {
    return { phase: this.phase, answerId: this.checkpoint === null ? null : this.gate?.id ?? null };
  }

  prepare({ startMs, gate }: LessonTimeline) {
    this.player.pauseVideo();
    this.gate = gate;
    this.originMs = startMs;
    this.positioned = false;
    this.checkpoint = null;
    this.replay = null;
    this.restoreMs = null;
    this.pending = null;
    this.pauseRequested = true;
    this.phase = "ready";
  }

  toggle(now: number): boolean {
    if (this.phase === "playing" || this.phase === "starting") {
      this.pending = null;
      this.pauseRequested = true;
      this.player.pauseVideo();
      this.phase = this.checkpoint === null ? "paused" : "waiting";
      return true;
    }
    if (this.replay) {
      this.start(now, this.replay.clip.startMs);
      return true;
    }
    if (this.checkpoint !== null || this.phase === "ended") return false;
    const resume = this.restoreMs ?? (this.positioned ? undefined : this.originMs);
    this.restoreMs = null;
    this.start(now, resume);
    return true;
  }

  replayDialogue(id: string, now: number): boolean {
    if (this.gate?.id !== id) return false;
    const returnMs = this.replay?.returnMs ?? this.restoreMs ?? this.checkpoint ??
      (this.positioned ? Math.round(this.player.getCurrentTime() * 1000) : this.originMs);
    this.beginReplay(this.gate, returnMs, now);
    return true;
  }

  /** Called only after the server has accepted the active answer. */
  acceptAnswer(id: string, next: DialogueGate | null, now: number): boolean {
    if (this.gate?.id !== id || this.checkpoint === null) return false;
    // Ordinary answers leave the iframe at the pause point. A replay may have
    // temporarily moved it, in which case restore the saved timeline cursor.
    const restore = this.replay?.returnMs ?? this.restoreMs;
    const pausedAt = restore ?? this.checkpoint;
    this.gate = next;
    this.checkpoint = null;
    this.replay = null;
    this.restoreMs = null;
    const duration = this.player.getDuration() * 1000;
    if (!next && duration > 0 && pausedAt >= duration - 45) {
      this.player.pauseVideo();
      this.pending = null;
      this.phase = "ended";
      return true;
    }
    const currentMs = this.player.getCurrentTime() * 1000;
    this.start(now, restore !== null && Math.abs(currentMs - restore) > POSITION_TOLERANCE_MS ? restore : undefined);
    return true;
  }

  tick(now: number, loop: boolean) {
    const ms = Math.round(this.player.getCurrentTime() * 1000);
    const state = this.player.getPlayerState();
    const playing = state === PLAYING;
    const hasPosition = Number.isSafeInteger(ms) && ms >= 0 && this.player.getDuration() > 0;

    if (this.pending) {
      const { startMs, since } = this.pending;
      const atTarget = startMs === undefined ||
        (ms >= startMs - POSITION_TOLERANCE_MS && ms <= startMs + 1500);
      const replayEnd = this.replay?.clip.endMs;
      if (hasPosition && playing && atTarget && (replayEnd === undefined || ms < replayEnd)) {
        this.pending = null;
        this.positioned = true;
        this.loaded = true;
      } else {
        if (now - since < START_TIMEOUT_MS) return;
        if (this.replay) this.restoreMs = this.replay.returnMs;
        else if (startMs !== undefined) this.restoreMs = startMs;
        this.replay = null;
        this.pending = null;
        this.pauseRequested = true;
        this.player.pauseVideo();
        this.phase = "stalled";
        return;
      }
    }

    if (!hasPosition) return;

    if (this.replay) {
      const { clip, returnMs } = this.replay;
      if (ms >= clip.endMs || (state === ENDED && ms >= clip.endMs - 100)) {
        this.checkpoint ??= ms;
        if (loop) {
          this.beginReplay(clip, returnMs, now);
        } else {
          this.replay = null;
          this.restoreMs = returnMs;
          this.pauseRequested = true;
          this.player.pauseVideo();
          this.phase = "waiting";
        }
      } else {
        this.phase = playing ? "playing" : "paused";
      }
      return;
    }

    if (this.checkpoint !== null) {
      if (playing && !this.pauseRequested) this.player.pauseVideo();
      this.pauseRequested = playing;
      if (state === PAUSED && this.restoreMs === null) this.checkpoint = ms;
      this.phase = "waiting";
      return;
    }

    if (!this.positioned && playing) {
      // Allow the iframe's initial overlay to start a fresh lesson. After
      // a pause or navigation, old player samples must not restart playback.
      if (this.phase !== "ready" || this.loaded) {
        this.player.pauseVideo();
        return;
      }
      this.pauseRequested = false;
      if (Math.abs(ms - this.originMs) > POSITION_TOLERANCE_MS) {
        this.start(now, this.originMs);
        return;
      }
      this.positioned = true;
      this.loaded = true;
    }
    if (!this.positioned) return;

    const gate = this.gate;
    if (gate && (ms >= gate.endMs || (state === ENDED && ms >= gate.endMs - 100))) {
      this.player.pauseVideo();
      this.pauseRequested = true;
      this.checkpoint = ms;
      this.phase = "waiting";
      if (loop) this.beginReplay(gate, ms, now);
    } else if (state === ENDED) {
      this.phase = "ended";
    } else if (state === UNSTARTED && this.phase === "playing") {
      // The iframe can drop the stream without emitting an API error.
      this.restoreMs = ms;
      this.phase = "stalled";
    } else if (playing && this.pauseRequested) {
      this.player.pauseVideo();
    } else if (playing) {
      this.phase = "playing";
    } else if (state === PAUSED && this.phase === "playing") {
      this.phase = "paused";
    }
  }

  private beginReplay(clip: DialogueGate, returnMs: number, now: number) {
    this.replay = { clip, returnMs };
    this.start(now, clip.startMs);
  }

  private start(now: number, startMs?: number) {
    this.pauseRequested = false;
    this.phase = "starting";
    this.pending = { since: now, startMs };
    if (startMs !== undefined) {
      if (!this.loaded || this.player.getPlayerState() === UNSTARTED) {
        this.player.loadVideoById({ videoId: this.videoId, startSeconds: startMs / 1000 });
        return;
      }
      this.player.pauseVideo();
      this.player.seekTo(startMs / 1000, true);
    }
    this.player.playVideo();
  }
}
