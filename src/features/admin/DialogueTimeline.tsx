"use client";

import { useState } from "react";
import type { AdminDialogue } from "@/api/admin";
import { formatVideoTime, type VideoSegment } from "@/features/video/youtube";

export function DialogueTimeline({ dialogues, scene, play }: {
  dialogues: AdminDialogue[];
  scene: VideoSegment;
  play: (segment: VideoSegment) => boolean;
}) {
  const [active, setActive] = useState<string>();
  const [notice, setNotice] = useState("");
  const duration = scene.endMs - scene.startMs;
  const lines = [...dialogues].sort((left, right) => left.startMs - right.startMs || left.order - right.order);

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
      <div className="admin-timeline-axis">
        <span>{formatVideoTime(scene.startMs, true)}</span>
        <span>{formatVideoTime(scene.endMs, true)}</span>
      </div>
      {lines.length > 0 && (
        <ol className="admin-timeline-lines">
          {lines.map((line) => (
            <li key={line.id}>
              <button className="admin-timeline-row" type="button" aria-current={active === line.id ? "true" : undefined}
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
      <p className="admin-muted" role="status">{notice}</p>
    </section>
  );
}
