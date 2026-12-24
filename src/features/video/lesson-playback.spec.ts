import { describe, expect, it, vi } from "vitest";
import { LessonPlayback } from "./lesson-playback";
import type { IFramePlayer } from "./youtube-api";

const videoId = "B-KrktB83c8";
const first = { id: "first", startMs: 12_910, endMs: 16_100 };
const later = { id: "later", startMs: 23_000, endMs: 25_500 };
const final = { id: "final", startMs: 286_830, endMs: 288_440 };

function setup(gate = first, startMs = 0) {
  let seconds = 0;
  let state = 5;
  let duration = 302.061;
  let now = 0;
  const player = {
    cueVideoById: vi.fn(),
    loadVideoById: vi.fn(({ startSeconds = 0 }) => { seconds = startSeconds; state = 1; }),
    playVideo: vi.fn(() => { state = 1; }),
    pauseVideo: vi.fn(() => { state = 2; }),
    seekTo: vi.fn((target: number) => { seconds = target; }),
    setPlaybackRate: vi.fn(),
    getPlaybackRate: () => 1,
    getAvailablePlaybackRates: () => [1],
    getCurrentTime: () => seconds,
    getDuration: () => duration,
    getPlayerState: () => state,
    destroy: vi.fn(),
  } satisfies IFramePlayer;
  const lesson = new LessonPlayback(player, videoId);
  lesson.prepare({ key: 0, startMs, gate });
  return {
    player, lesson,
    start() { lesson.toggle(now); lesson.tick(now, false); },
    accept(id: string, next: typeof first | null) { return lesson.acceptAnswer(id, next, now); },
    replay(id: string) { return lesson.replayDialogue(id, now); },
    sample(ms: number, loop = false, playerState = 1) {
      seconds = ms / 1000;
      state = playerState;
      lesson.tick(now += 25, loop);
    },
    expire() { duration = 0; lesson.tick(now + 8000, false); },
  };
}

describe("continuous lesson playback", () => {
  it("plays the opening, pauses at each dialogue, and plays the ending to the source end", () => {
    const { player, lesson, start, sample, accept } = setup();
    start();
    expect(player.loadVideoById).toHaveBeenCalledWith({ videoId, startSeconds: 0 });
    sample(10_000);
    sample(first.endMs - 1);
    expect(lesson.state).toEqual({ phase: "playing", answerId: null });
    expect(accept(first.id, later)).toBe(false);
    sample(first.endMs + 20);
    expect(player.getPlayerState()).toBe(2);
    expect(lesson.state).toEqual({ phase: "waiting", answerId: first.id });
    expect(accept(later.id, null)).toBe(false);
    expect(accept(first.id, later)).toBe(true);
    expect(player.getCurrentTime()).toBe(16.12);
    expect(player.seekTo).not.toHaveBeenCalled();
    sample(21_000);
    expect(lesson.state).toEqual({ phase: "playing", answerId: null });
    sample(later.endMs);
    expect(lesson.state).toEqual({ phase: "waiting", answerId: later.id });
    expect(accept(later.id, null)).toBe(true);
    expect(player.getCurrentTime()).toBe(25.5);
    sample(302_000);
    expect(lesson.state).toEqual({ phase: "playing", answerId: null });
    sample(302_061, false, 0);
    expect(lesson.state).toEqual({ phase: "ended", answerId: null });
    expect(player.seekTo).not.toHaveBeenCalled();
  });

  it("plays the outro until YouTube reports the actual source end", () => {
    const { player, lesson, start, sample, accept } = setup(final, 285_000);
    start();
    sample(final.endMs);
    expect(accept(final.id, null)).toBe(true);
    sample(300_000);
    expect(lesson.state.phase).toBe("playing");
    sample(302_061, false, 0);
    expect(lesson.state.phase).toBe("ended");
    expect(player.seekTo).not.toHaveBeenCalled();
  });

  it("replays just the dialogue and restores the original timeline cursor", () => {
    const { player, lesson, start, sample, replay, accept } = setup();
    start();
    sample(first.endMs + 35);
    expect(replay(first.id)).toBe(true);
    expect(player.seekTo).toHaveBeenLastCalledWith(12.91, true);
    sample(first.startMs);
    sample(first.endMs);
    expect(lesson.state).toEqual({ phase: "waiting", answerId: first.id });
    expect(player.getPlayerState()).toBe(2);
    replay(first.id);
    sample(first.startMs + 500);
    accept(first.id, later);
    expect(player.seekTo).toHaveBeenLastCalledWith(16.135, true);
    sample(16_135);
    expect(lesson.state).toEqual({ phase: "playing", answerId: null });
  });

  it("loops only the active dialogue and invalidates replay on manual navigation", () => {
    const { player, lesson, start, sample } = setup();
    start();
    sample(first.endMs, true);
    expect(player.seekTo).toHaveBeenLastCalledWith(12.91, true);
    sample(first.startMs, true);
    sample(first.endMs, true);
    expect(player.seekTo).toHaveBeenCalledTimes(2);
    lesson.prepare({ key: 1, startMs: first.endMs, gate: later });
    expect(lesson.state).toEqual({ phase: "ready", answerId: null });
    start();
    expect(player.seekTo).toHaveBeenLastCalledWith(16.1, true);
    sample(later.endMs);
    expect(lesson.state.answerId).toBe(later.id);
  });

  it("ignores stale playing samples after a requested start is paused", () => {
    const { player, lesson, sample } = setup();
    lesson.toggle(0);
    lesson.toggle(1);
    sample(200);
    expect(lesson.state).toEqual({ phase: "paused", answerId: null });
    expect(player.getPlayerState()).toBe(2);
    expect(player.loadVideoById).toHaveBeenCalledTimes(1);
  });

  it("restarts an interrupted source from the last playback position on Continue", () => {
    const { player, lesson, start, sample } = setup();
    start();
    sample(10_600, false, -1);
    expect(lesson.state).toEqual({ phase: "stalled", answerId: null });
    lesson.toggle(100);
    expect(player.loadVideoById).toHaveBeenLastCalledWith({ videoId, startSeconds: 10.6 });
    sample(10_650);
    expect(lesson.state.phase).toBe("playing");
  });

  it("allows a retry when playback never loads enough to report a duration", () => {
    const { lesson, expire } = setup();
    lesson.toggle(0);
    expire();
    expect(lesson.state).toEqual({ phase: "stalled", answerId: null });
    expect(lesson.toggle(9000)).toBe(true);
  });
});
