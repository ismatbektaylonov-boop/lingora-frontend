"use client";

import { useState } from "react";
import type { AdminDialogue } from "@/api/admin";
import { formatVideoTime, type VideoSegment } from "@/features/video/youtube";

export function DialogueTimeline({ dialogues, scene, play, seek, time }: {
  dialogues: AdminDialogue[];
  scene: VideoSegment;
  play: (segment: VideoSegment) => boolean;
  seek: (ms: number) => boolean;
  time: number | null;
}) {
  const [active, setActive] = useState<string>();
  const [notice, setNotice] = useState("");
  const [seekMs, setSeekMs] = useState(String(scene.startMs));
  const duration = scene.endMs - scene.startMs;
  const lines = [...dialogues].sort((left, right) => left.startMs - right.startMs || left.order - right.order);

  const gaps = lines.flatMap((line, index) => {
    const previous = lines[index - 1]?.endMs ?? scene.startMs;
    return line.startMs > previous ? [{ start: previous, end: line.startMs }] : [];
  });
  const last = lines.at(-1)?.endMs ?? scene.startMs;
  if (last < scene.endMs) gaps.push({ start: last, end: scene.endMs });

  function preview(id: string, segment: VideoSegment, label: string) {
    if (!play(segment)) {
      setNotice("Wait for the YouTube player to load before previewing.");
      return;
    }
    setActive(id);
    setNotice(`Previewing ${label}.`);
  }

  return (
    <section className="panel admin-timeline" aria-labelledby="dialogue-timeline-title">
      <div className="admin-section-head">
        <h4 id="dialogue-timeline-title">Dialogue timeline</h4>
        <button className="button" type="button" onClick={() => preview("scene", scene, "the scene")}>Preview saved scene clip</button>
      </div>
      <div className="admin-actions">
        <label>Seek video timestamp (ms) <input type="number" min={scene.startMs} max={scene.endMs} value={seekMs} onChange={(event) => setSeekMs(event.target.value)} /></label>
        <button type="button" className="button" onClick={() => setNotice(seekMs && Number(seekMs) >= scene.startMs && Number(seekMs) <= scene.endMs && seek(Number(seekMs)) ? "" : "Load the video and enter a valid timestamp.")}>Seek</button>
        {time !== null && <span>Video {formatVideoTime(time, true)} · Scene {time >= scene.startMs && time <= scene.endMs ? formatVideoTime(time - scene.startMs, true) : "outside scene"}</span>}
      </div>
      <div className="admin-timeline-axis">
        <span>{formatVideoTime(scene.startMs, true)}</span>
        <span>{formatVideoTime(scene.endMs, true)}</span>
      </div>
      {lines.length > 0 && (
        <ol className="admin-timeline-lines">
          {lines.map((line) => (
            <li key={line.id}>
              <button className="admin-timeline-row" type="button" aria-current={(time === null ? active === line.id : time >= line.startMs && time < line.endMs) ? "true" : undefined}
                onClick={() => preview(line.id, line, `line ${line.order}`)}>
                <span>Preview line {line.order}{line.speaker ? ` · ${line.speaker}` : ""}</span>
                <span className="admin-muted">{formatVideoTime(line.startMs, true)}–{formatVideoTime(line.endMs, true)}</span>
                <span className="admin-timeline-track" aria-hidden="true">
                  <span style={{
                    insetInlineStart: `${100 * (line.startMs - scene.startMs) / duration}%`,
                    width: `${100 * (line.endMs - line.startMs) / duration}%`,
                  }} />
                </span>
              </button>
            </li>
          ))}
        </ol>
      )}
      {gaps.length > 0 && <details>
        <summary>{gaps.length} uncovered ranges to review for speech or intentional silence</summary>
        <ul>{gaps.map(({ start, end }) => <li key={start}>
          <button type="button" className="button" onClick={() => preview("gap", { startMs: start, endMs: end }, "uncovered range")}>
            {formatVideoTime(start, true)}–{formatVideoTime(end, true)} video time
          </button>
        </li>)}</ul>
      </details>}
      <p className="admin-muted" role="status">{notice}</p>
    </section>
  );
}
