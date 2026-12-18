"use client";

import { useEffect, useImperativeHandle, useRef, useState, type Ref } from "react";
import { loadYouTubeApi, type IFramePlayer, type VideoCue } from "./youtube-api";
import { previewPosition, type VideoSegment } from "./youtube";
import "./video.css";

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
}: {
  videoId: string;
  title: string;
  segment?: VideoSegment;
  ref?: Ref<YouTubeControls>;
  onTime?: (timeMs: number | null) => void;
}) {
  const host = useRef<HTMLDivElement>(null);
  const player = useRef<IFramePlayer | null>(null);
  const ready = useRef(false);
  const range = useRef<{ clip: VideoSegment; reached: boolean } | null>(null);
  const playTimer = useRef<number | undefined>(undefined);
  const requestedCue = useRef<VideoCue | null>(null);
  const [status, setStatus] = useState<PlayerStatus>({ kind: "loading" });
  const [retry, setRetry] = useState(0);
  const [played, setPlayed] = useState(false);
  const [blocked, setBlocked] = useState(false);
  const startMs = segment?.startMs;
  const endMs = segment?.endMs;

  function play(clip?: VideoSegment) {
    const instance = player.current;
    if (!ready.current || !instance) return false;
    range.current = clip ? { clip, reached: false } : null;
    host.current?.scrollIntoView({ block: "nearest" });
    window.clearTimeout(playTimer.current);
    const cue = {
      videoId,
      startSeconds: clip ? clip.startMs / 1000 : 0,
      endSeconds: clip ? clip.endMs / 1000 : undefined,
    };
    requestedCue.current = cue;
    playTimer.current = window.setTimeout(() => {
      const state = instance.getPlayerState();
      if (state === 1 && (!range.current || range.current.reached)) return;
      if (state === 1) instance.pauseVideo();
      if (state !== 3) instance.cueVideoById(cue);
      setBlocked(true);
    }, 4000);
    setPlayed(true);
    setBlocked(false);
    // Timeline clips share a video. Seeking leaves the current stream loaded.
    instance.seekTo(cue.startSeconds, true);
    instance.playVideo();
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

  useEffect(() => {
    const container = host.current;
    if (!container) return;
    let active = true;
    let instance: IFramePlayer | undefined;
    let iframe: HTMLIFrameElement | undefined;
    let iframeTimer: number | undefined;
    range.current = startMs !== undefined && endMs !== undefined
      ? { clip: { startMs, endMs }, reached: false }
      : null;

    function fail(message: string) {
      if (!active) return;
      window.clearTimeout(iframeTimer);
      window.clearTimeout(playTimer.current);
      ready.current = false;
      onTime?.(null);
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
            if (!active) return;
            window.clearTimeout(iframeTimer);
            player.current = target;
            ready.current = true;
            if (startMs !== undefined && endMs !== undefined) {
              target.cueVideoById({
                videoId, startSeconds: startMs / 1000, endSeconds: endMs / 1000,
              });
            }
            setStatus({ kind: "ready" });
          },
          onError: ({ data }) => fail(describeError(data)),
          onStateChange: ({ data }) => {
            if (active && (data === 0 || data === 1) && !range.current) {
              window.clearTimeout(playTimer.current);
              setBlocked(false);
            }
          },
          onAutoplayBlocked: () => {
            if (active) {
              window.clearTimeout(playTimer.current);
              const cue = requestedCue.current;
              if (cue) player.current?.cueVideoById(cue);
              setBlocked(true);
            }
          },
        },
      });
    }).catch(() => fail("YouTube’s player couldn’t load. Check your connection and try again."));

    const timer = window.setInterval(() => {
      const current = player.current;
      if (!ready.current || !current) return;
      const ms = Math.round(current.getCurrentTime() * 1000);
      if (Number.isSafeInteger(ms) && ms >= 0 && current.getDuration() > 0) {
        onTime?.(ms);
        const selection = range.current;
        if (!selection || current.getPlayerState() !== 1) return;

        // A seek is asynchronous. Its first samples can still belong to the old clip.
        const position = previewPosition(selection.clip, selection.reached, ms);
        if (position === "inside" && !selection.reached) {
          selection.reached = true;
          window.clearTimeout(playTimer.current);
          setBlocked(false);
        } else if (position === "ended") {
          current.pauseVideo();
        }
      }
    }, 100);

    return () => {
      active = false;
      window.clearTimeout(iframeTimer);
      window.clearInterval(timer);
      window.clearTimeout(playTimer.current);
      ready.current = false;
      requestedCue.current = null;
      player.current = null;
      instance?.destroy();
      iframe?.remove();
    };
  }, [videoId, title, startMs, endMs, retry, onTime]);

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
      {status.kind === "ready" && segment && (
        <button type="button" className="button secondary" onClick={() => play(segment)}>
          {played ? "Replay clip" : "Play clip"}
        </button>
      )}
      {status.kind === "ready" && blocked && (
        <p role="status">Use the play button inside the YouTube player to start playback.</p>
      )}
    </div>
  );
}
