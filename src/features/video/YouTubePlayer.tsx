"use client";

import { useEffect, useEffectEvent, useImperativeHandle, useLayoutEffect, useRef, useState, type Ref } from "react";
import { loadYouTubeApi, type IFramePlayer, type VideoCue } from "./youtube-api";
import { previewPosition, type VideoSegment } from "./youtube";
import { LessonPlayback, type DialogueGate, type LessonPlaybackState, type LessonTimeline } from "./lesson-playback";
import "./video.css";

const ENDED = 0;
const PLAYING = 1;
const PAUSED = 2;
const PLAYBACK_WAIT_MS = 4000;

type Playback = {
  clip?: VideoSegment;
  requestedAt?: number;
  enteredClip: boolean;
  retried?: boolean;
  finished?: boolean;
};

type PlayerStatus = { kind: "loading" | "ready" } | { kind: "error"; message: string };
export interface YouTubeControls {
  play(segment?: VideoSegment): boolean;
  currentTime(): number | null;
  seek(ms: number): boolean;
  duration(): number | null;
  toggleLessonPlayback(): boolean;
  replayDialogue(id: string): boolean;
  acceptLessonAnswer(id: string, next: DialogueGate | null): boolean;
}

function cueFor(videoId: string, clip?: VideoSegment): VideoCue {
  return { videoId, startSeconds: clip && clip.startMs / 1000, endSeconds: clip && clip.endMs / 1000 };
}

function describeError(code: number) {
  if (code === 101 || code === 150 || code === 153)
    return "YouTube wouldn’t play this video in Lingora. You can open it on YouTube.";
  if (code === 100)
    return "This video may be private or removed. Check the source on YouTube.";
  return "YouTube couldn’t play this video. Check the source and try again.";
}

export function YouTubePlayer({
  videoId,
  title,
  segment,
  ref,
  onTime,
  showPlaybackButton = true,
  selectionKey,
  playbackRate = 1,
  autoReplay = false,
  timeline,
  onTimelineState,
  onTimelineEnd,
  autoplayTimeline = false,
}: {
  videoId: string;
  title: string;
  segment?: VideoSegment;
  ref?: Ref<YouTubeControls>;
  onTime?: (timeMs: number | null) => void;
  showPlaybackButton?: boolean;
  selectionKey?: string;
  playbackRate?: number;
  autoReplay?: boolean;
  timeline?: LessonTimeline;
  onTimelineState?: (state: LessonPlaybackState) => void;
  onTimelineEnd?: () => void;
  autoplayTimeline?: boolean;
}) {
  const host = useRef<HTMLDivElement>(null);
  const player = useRef<IFramePlayer | null>(null);
  const ready = useRef(false);
  const lessonPlayback = useRef<LessonPlayback | null>(null);
  const lastClip = useRef<VideoSegment | undefined>(undefined);
  const scheduledCue = useRef<number | undefined>(undefined);
  const playback = useRef<Playback>({ enteredClip: false });
  const [status, setStatus] = useState<PlayerStatus>({ kind: "loading" });
  const [retry, setRetry] = useState(0);
  const [played, setPlayed] = useState(false);
  const [unsupportedRate, setUnsupportedRate] = useState<number>();
  const [blockedSelection, setBlockedSelection] = useState<string | null>(null);
  const selection = selectionKey ?? `${segment?.startMs}:${segment?.endMs}`;
  const startMs = segment?.startMs;
  const endMs = segment?.endMs;
  const interactive = timeline !== undefined;
  const timelineKey = timeline?.key;

  function startPlayback(instance: IFramePlayer, clip?: VideoSegment) {
    playback.current = { clip, enteredClip: false, requestedAt: performance.now() };
    if (clip && lastClip.current?.startMs === clip.startMs && lastClip.current.endMs === clip.endMs) {
      instance.pauseVideo();
      instance.seekTo(clip.startMs / 1000, true);
      instance.playVideo();
    } else {
      instance.loadVideoById(cueFor(videoId, clip));
    }
  }
  const restartPlayback = useEffectEvent(startPlayback);

  function play(clip = segment) {
    const instance = player.current;
    if (!ready.current || !instance) return false;
    if (showPlaybackButton) host.current?.scrollIntoView({ block: "nearest" });
    cancelAnimationFrame(scheduledCue.current ?? 0);
    startPlayback(instance, clip);
    setPlayed(true);
    setBlockedSelection(null);
    return true;
  }

  useImperativeHandle(ref, () => ({
    play,
    toggleLessonPlayback() {
      return lessonPlayback.current?.toggle(performance.now()) ?? false;
    },
    replayDialogue(id) {
      return lessonPlayback.current?.replayDialogue(id, performance.now()) ?? false;
    },
    acceptLessonAnswer(id, next) {
      return lessonPlayback.current?.acceptAnswer(id, next, performance.now()) ?? false;
    },
    duration() {
      const duration = player.current?.getDuration() ?? 0;
      return duration > 0 ? Math.round(duration * 1000) : null;
    },
    seek(ms) {
      const instance = player.current;
      if (interactive || !ready.current || !instance || !Number.isSafeInteger(ms) ||
        ms < 0 || ms > instance.getDuration() * 1000) return false;
      cancelAnimationFrame(scheduledCue.current ?? 0);
      playback.current = { enteredClip: false };
      instance.pauseVideo();
      instance.seekTo(ms / 1000, true);
      return true;
    },
    currentTime() {
      const instance = player.current;
      if (!ready.current || !instance || !(instance.getDuration() > 0)) return null;
      const ms = Math.round(instance.getCurrentTime() * 1000);
      return Number.isSafeInteger(ms) && ms >= 0 ? ms : null;
    },
  }));

  // Selection changes invalidate the previous request and cue the next range
  // immediately, while the iframe stays mounted for the life of the source.
  useLayoutEffect(() => {
    if (interactive) return;
    const clip = startMs === undefined || endMs === undefined ? undefined : { startMs, endMs };
    playback.current = { clip, enteredClip: false };
    const instance = player.current;
    if (!ready.current || !instance) return;
    instance.pauseVideo();
    if (clip && !lastClip.current) {
      scheduledCue.current = requestAnimationFrame(() => instance.cueVideoById(cueFor(videoId, clip)));
      return () => cancelAnimationFrame(scheduledCue.current ?? 0);
    }
  }, [videoId, startMs, endMs, selectionKey, interactive]);

  const prepareTimeline = useEffectEvent(() => {
    if (timeline && lessonPlayback.current) {
      lessonPlayback.current.prepare(timeline);
      onTimelineState?.(lessonPlayback.current.state);
    }
  });

  useLayoutEffect(() => {
    prepareTimeline();
  }, [timelineKey]);

  const initializeClip = useEffectEvent((instance: IFramePlayer) => {
    if (timeline) {
      lessonPlayback.current = new LessonPlayback(instance, videoId);
      lessonPlayback.current.prepare(timeline);
      onTimelineState?.(lessonPlayback.current.state);
      if (autoplayTimeline) lessonPlayback.current.toggle(performance.now());
      else instance.cueVideoById({ videoId, startSeconds: timeline.startMs / 1000 });
    } else if (segment) instance.cueVideoById(cueFor(videoId, segment));
  });
  const settings = useEffectEvent(() => ({ playbackRate, autoReplay }));
  const reportTimelineState = useEffectEvent((state: LessonPlaybackState) => onTimelineState?.(state));
  const finishTimeline = useEffectEvent(() => onTimelineEnd?.());
  const reportTime = useEffectEvent((ms: number | null) => onTime?.(ms));
  const selectionForNotice = useEffectEvent(() => selection);

  useEffect(() => {
    const container = host.current;
    if (!container) return;
    let active = true;
    let failed = false;
    let instance: IFramePlayer | undefined;
    let iframe: HTMLIFrameElement | undefined;
    let iframeTimer: number | undefined;
    let rateCheckAt = 0;
    let reportedEnd = false;

    function fail(message: string) {
      if (!active || failed) return;
      failed = true;
      window.clearTimeout(iframeTimer);
      ready.current = false;
      lessonPlayback.current = null;
      if (interactive) reportTimelineState({ phase: "stalled", answerId: null });
      reportTime(null);
      setStatus({ kind: "error", message });
    }

    void loadYouTubeApi().then((api) => {
      if (!active) return;
      iframe = document.createElement("iframe");
      const query = new URLSearchParams({
        enablejsapi: "1", origin: window.location.origin, playsinline: "1", rel: "0",
      });
      if (interactive) {
        query.set("controls", "0");
        query.set("disablekb", "1");
      }
      iframe.src = `https://www.youtube-nocookie.com/embed/${videoId}?${query}`;
      iframe.title = title;
      iframe.allow = "autoplay; encrypted-media; picture-in-picture; fullscreen";
      iframe.allowFullscreen = true;
      iframe.referrerPolicy = "strict-origin-when-cross-origin";
      container.appendChild(iframe);
      iframeTimer = window.setTimeout(() => fail("YouTube’s player didn’t respond. Check your connection and try again."), 15000);
      instance = new api.Player(iframe, {
        events: {
          onReady: ({ target }) => {
            if (!active || failed) return;
            window.clearTimeout(iframeTimer);
            player.current = target;
            ready.current = true;
            initializeClip(target);
            setStatus({ kind: "ready" });
          },
          onError: ({ data }) => fail(describeError(data)),
        },
      });
    }).catch(() => fail("YouTube’s player couldn’t load. Check your connection and try again."));

    // One clock observes only the current request. YouTube state events cannot
    // identify which segment caused them, so they never change playback here.
    const timer = window.setInterval(() => {
      const current = player.current;
      if (!ready.current || !current) return;
      const request = playback.current;
      const ms = Math.round(current.getCurrentTime() * 1000);
      const state = current.getPlayerState();
      const playing = state === PLAYING;
      const { playbackRate: rate, autoReplay: loop } = settings();
      const now = performance.now();
      if (playing && now >= rateCheckAt) {
        rateCheckAt = now + 300;
        const available = current.getAvailablePlaybackRates();
        if (available.length) {
          const supported = available.includes(rate);
          const requested = supported ? rate : 1;
          if (current.getPlaybackRate() !== requested) current.setPlaybackRate(requested);
          setUnsupportedRate(supported ? undefined : rate);
        }
      }
      if (lessonPlayback.current) {
        lessonPlayback.current.tick(now, loop);
        const snapshot = lessonPlayback.current.state;
        reportTimelineState(snapshot);
        const ended = snapshot.phase === "ended";
        if (ended && !reportedEnd) finishTimeline();
        reportedEnd = ended;
        return;
      }
      if (Number.isSafeInteger(ms) && ms >= 0 && current.getDuration() > 0) {
        reportTime(ms);
        const clip = request.clip;
        const position = clip && previewPosition(clip, request.enteredClip, ms);
        if (playing && (!clip || position === "inside")) {
          if (!request.enteredClip) setBlockedSelection(null);
          lastClip.current = clip;
          request.enteredClip = true;
          request.finished = false;
          request.requestedAt = undefined;
        } else if (clip && request.enteredClip && !request.finished && ms >= clip.endMs - (state === ENDED ? 120 : state === PAUSED ? 45 : 0)) {
          request.finished = true;
          current.pauseVideo();
          if (loop) {
            restartPlayback(current, clip);
          } else if (ms > clip.endMs + 150) {
            current.seekTo(Math.max(clip.startMs, clip.endMs - 60) / 1000, false);
          }
        } else if (playing && clip && request.requestedAt === undefined) {
          current.pauseVideo();
        }
      }
      if (request.requestedAt !== undefined && performance.now() - request.requestedAt >= PLAYBACK_WAIT_MS) {
        if (request.clip && !request.retried) {
          request.retried = true;
          request.requestedAt = performance.now();
          current.loadVideoById(cueFor(videoId, request.clip));
        } else {
          request.requestedAt = undefined;
          if (playing) current.pauseVideo();
          setBlockedSelection(selectionForNotice());
        }
      }
    }, interactive ? 25 : 50);

    return () => {
      active = false;
      window.clearTimeout(iframeTimer);
      window.clearInterval(timer);
      ready.current = false;
      lessonPlayback.current = null;
      lastClip.current = undefined;
      player.current = null;
      instance?.destroy();
      iframe?.remove();
    };
  }, [videoId, title, retry, interactive]);

  return (
    <div className="youtube-player">
      <div className="youtube-frame" ref={host} hidden={status.kind === "error"} />
      {status.kind === "loading" && <p role="status">Loading YouTube player…</p>}
      {status.kind === "error" && (
        <div className="youtube-actions">
          <p className="notice" role="alert">{status.message}</p>
          <button type="button" className="button" onClick={() => {
            setStatus({ kind: "loading" });
            setRetry((previous) => previous + 1);
          }}>Retry player</button>
          <a className="button" href={`https://www.youtube.com/watch?v=${videoId}${startMs === undefined ? "" : `&t=${Math.floor(startMs / 1000)}s`}`} target="_blank" rel="noreferrer">
            Open on YouTube <span className="sr-only">(new tab)</span>
          </a>
        </div>
      )}
      {status.kind === "ready" && segment && showPlaybackButton && (
        <button type="button" className="button secondary" onClick={() => play(segment)}>
          {played ? "Replay clip" : "Play clip"}
        </button>
      )}
      {status.kind === "ready" && unsupportedRate === playbackRate && playbackRate !== 1 && (
        <p role="status">This video is playing at 1× because the selected speed is unavailable.</p>
      )}
      {status.kind === "ready" && blockedSelection === selection && (
        <p role="status">
          {!showPlaybackButton
            ? "Playback couldn’t start. Select Lingora’s Replay button below the video."
            : "Playback couldn’t start. Select the same Lingora playback control to try again."}
        </p>
      )}
    </div>
  );
}
