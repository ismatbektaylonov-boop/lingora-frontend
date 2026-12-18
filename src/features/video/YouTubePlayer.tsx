"use client";

import { useEffect, useEffectEvent, useImperativeHandle, useLayoutEffect, useRef, useState, type Ref } from "react";
import { loadYouTubeApi, type IFramePlayer, type VideoCue } from "./youtube-api";
import { previewPosition, type VideoSegment } from "./youtube";
import "./video.css";

const PLAYING = 1;
const PLAYBACK_WAIT_MS = 4000;

type Playback = {
  clip?: VideoSegment;
  requestedAt?: number;
  enteredClip: boolean;
};

type PlayerStatus = { kind: "loading" | "ready" } | { kind: "error"; message: string };
export interface YouTubeControls {
  play(segment?: VideoSegment): boolean;
  currentTime(): number | null;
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
}: {
  videoId: string;
  title: string;
  segment?: VideoSegment;
  ref?: Ref<YouTubeControls>;
  onTime?: (timeMs: number | null) => void;
  showPlaybackButton?: boolean;
  selectionKey?: string;
}) {
  const host = useRef<HTMLDivElement>(null);
  const player = useRef<IFramePlayer | null>(null);
  const ready = useRef(false);
  const playback = useRef<Playback>({ enteredClip: false });
  const [status, setStatus] = useState<PlayerStatus>({ kind: "loading" });
  const [retry, setRetry] = useState(0);
  const [played, setPlayed] = useState(false);
  const [blockedSelection, setBlockedSelection] = useState<string | null>(null);
  const selection = selectionKey ?? `${segment?.startMs}:${segment?.endMs}`;
  const startMs = segment?.startMs;
  const endMs = segment?.endMs;

  function cueFor(clip?: VideoSegment): VideoCue {
    return { videoId, startSeconds: clip && clip.startMs / 1000, endSeconds: clip && clip.endMs / 1000 };
  }

  function play(clip = segment) {
    const instance = player.current;
    if (!ready.current || !instance) return false;
    if (showPlaybackButton) host.current?.scrollIntoView({ block: "nearest" });
    playback.current = { clip, enteredClip: false, requestedAt: performance.now() };
    instance.pauseVideo();
    instance.loadVideoById(cueFor(clip));
    setPlayed(true);
    setBlockedSelection(null);
    return true;
  }

  useImperativeHandle(ref, () => ({
    play,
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
    const clip = startMs === undefined || endMs === undefined ? undefined : { startMs, endMs };
    playback.current = { clip, enteredClip: false };
    const instance = player.current;
    if (!ready.current || !instance) return;
    instance.pauseVideo();
    if (clip) instance.cueVideoById({
      videoId, startSeconds: clip.startMs / 1000, endSeconds: clip.endMs / 1000,
    });
  }, [videoId, startMs, endMs, selectionKey]);

  const initializeClip = useEffectEvent((instance: IFramePlayer) => {
    if (segment) instance.cueVideoById(cueFor(segment));
  });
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

    function fail(message: string) {
      if (!active || failed) return;
      failed = true;
      window.clearTimeout(iframeTimer);
      ready.current = false;
      reportTime(null);
      setStatus({ kind: "error", message });
    }

    void loadYouTubeApi().then((api) => {
      if (!active) return;
      iframe = document.createElement("iframe");
      const query = new URLSearchParams({
        enablejsapi: "1", origin: window.location.origin, playsinline: "1", rel: "0",
      });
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
      const playing = current.getPlayerState() === PLAYING;
      if (Number.isSafeInteger(ms) && ms >= 0 && current.getDuration() > 0) {
        reportTime(ms);
        const clip = request.clip;
        const position = clip && previewPosition(clip, request.enteredClip, ms);
        if (playing && (!clip || position === "inside")) {
          if (!request.enteredClip) setBlockedSelection(null);
          request.enteredClip = true;
          request.requestedAt = undefined;
        } else if (playing && clip && (request.enteredClip || request.requestedAt === undefined)) {
          current.pauseVideo();
        }
      }
      if (request.requestedAt !== undefined && performance.now() - request.requestedAt >= PLAYBACK_WAIT_MS) {
        request.requestedAt = undefined;
        if (playing) current.pauseVideo();
        setBlockedSelection(selectionForNotice());
      }
    }, 50);

    return () => {
      active = false;
      window.clearTimeout(iframeTimer);
      window.clearInterval(timer);
      ready.current = false;
      player.current = null;
      instance?.destroy();
      iframe?.remove();
    };
  }, [videoId, title, retry]);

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
      {status.kind === "ready" && blockedSelection === selection && (
        <p role="status">Use the play button inside the YouTube player to start playback.</p>
      )}
    </div>
  );
}
