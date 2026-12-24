"use client";

import { useState, type RefObject } from "react";
import { InputField } from "@/components/form-validation";
import { YouTubePlayer, type YouTubeControls } from "@/features/video/YouTubePlayer";
import { formatVideoTime, validSegment, type VideoSegment } from "@/features/video/youtube";

export function VideoPreview({ videoId, controls, onTime }: {
  videoId: string;
  controls: RefObject<YouTubeControls | null>;
  onTime?: (ms: number | null) => void;
}) {
  const [time, setTime] = useState<number | null>(null);
  const [notice, setNotice] = useState("");
  return (
    <div className="admin-video">
      <YouTubePlayer ref={controls} videoId={videoId} title="Scene video preview" onTime={(ms) => { setTime(ms); onTime?.(ms); }} />
      <div className="admin-actions">
        <button className="button" type="button" onClick={() => {
          setNotice(controls.current?.play() ? "" : "Wait for the YouTube player to load.");
        }}>Play full video</button>
        <p className="admin-muted">
          {time === null ? "Play the video to capture a timestamp." : `Playback time ${formatVideoTime(time, true)}`}
        </p>
      </div>
      {notice && <p className="admin-muted" role="status">{notice}</p>}
    </div>
  );
}

export type SegmentValues = { startMs: string; endMs: string };

export function SegmentFields({
  label,
  values,
  onChange,
  controls,
  bounds,
}: {
  label: "Clip" | "Dialogue";
  values: SegmentValues;
  onChange: (values: SegmentValues) => void;
  controls: () => YouTubeControls | null;
  bounds?: VideoSegment;
}) {
  const [notice, setNotice] = useState("");
  const segment = { startMs: Number(values.startMs), endMs: Number(values.endMs) };

  function capture(boundary: keyof SegmentValues) {
    const time = controls()?.currentTime();
    if (time === undefined || time === null) {
      setNotice("Start playback before capturing a timestamp.");
      return;
    }
    if (bounds && (time < bounds.startMs || time > bounds.endMs)) {
      setNotice("Move playback within the scene’s clip before capturing dialogue timestamps.");
      return;
    }
    onChange({ ...values, [boundary]: String(time) });
    setNotice(`${boundary === "startMs" ? "Start" : "End"} set to ${formatVideoTime(time, true)}.`);
  }

  function preview() {
    if (!values.startMs || !values.endMs || !validSegment(segment) ||
        (bounds && (segment.startMs < bounds.startMs || segment.endMs > bounds.endMs))) {
      setNotice("Enter an increasing start and end within the video range before previewing.");
      return;
    }
    const player = controls();
    if (!player?.play(segment)) {
      setNotice("Wait for the YouTube player to load before previewing.");
      return;
    }
    setNotice(`Previewing ${formatVideoTime(segment.startMs, true)} to ${formatVideoTime(segment.endMs, true)}.`);
  }

  return (
    <div className="admin-segment">
      <div className="admin-grid">
        <InputField label={`${label} start (ms)`} name="startMs" type="number"
          min={bounds?.startMs ?? 0} max={bounds ? bounds.endMs - 1 : Number.MAX_SAFE_INTEGER}
          required value={values.startMs}
          hint={values.startMs && segment.startMs >= 0 ? formatVideoTime(segment.startMs, true) : undefined}
          onChange={(event) => onChange({ ...values, startMs: event.target.value })} />
        <InputField label={`${label} end (ms)`} name="endMs" type="number"
          min={bounds ? bounds.startMs + 1 : 1} max={bounds?.endMs ?? Number.MAX_SAFE_INTEGER}
          required value={values.endMs}
          hint={values.endMs && segment.endMs >= 0 ? formatVideoTime(segment.endMs, true) : undefined}
          onChange={(event) => onChange({ ...values, endMs: event.target.value })} />
      </div>
      <div className="admin-actions">
        <button className="button" type="button" onClick={() => capture("startMs")}>Set Start</button>
        <button className="button" type="button" onClick={() => capture("endMs")}>Set End</button>
        <button className="button secondary" type="button" onClick={preview}>
          Preview {label === "Clip" ? "scene clip" : "dialogue clip"}
        </button>
      </div>
      <p className="admin-muted" role="status">{notice}</p>
    </div>
  );
}
