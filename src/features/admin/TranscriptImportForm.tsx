"use client";

import { useEffect, useState } from "react";
import { ApiError } from "@/api/client";
import type { AdminApi, AdminScene, TranscriptResult, TranscriptionJob } from "@/api/admin";
import { InputField, SelectField, TextAreaField } from "@/components/form-validation";
import { formatVideoTime } from "@/features/video/youtube";
import { EditorForm, textValue } from "./admin-ui";
import { parseTranscript, type Transcript } from "./transcript";

export function TranscriptImportForm({ admin, scene, duration, cancel, onImported }: {
  admin: AdminApi;
  scene: AdminScene;
  duration: () => number | null;
  cancel: () => void;
  onImported: (result: TranscriptResult) => void;
}) {
  const [preview, setPreview] = useState<{ input: Transcript; result: TranscriptResult }>();
  const [page, setPage] = useState(1);
  const [job, setJob] = useState<TranscriptionJob>();
  const [jobError, setJobError] = useState("");
  const [generated, setGenerated] = useState("");
  const activeJob = job?.status === "queued" || job?.status === "running";
  const jobId = job?.id;
  useEffect(() => {
    if (!activeJob || !jobId) return;
    const controller = new AbortController();
    const timer = window.setInterval(() => {
      void admin.getTranscription(scene.id, jobId, controller.signal).then(setJob)
        .catch(() => { if (!controller.signal.aborted) setJobError("Unable to refresh the transcription status."); });
    }, 2500);
    return () => { controller.abort(); window.clearInterval(timer); };
  }, [admin, scene.id, activeJob, jobId]);

  if (!preview) return (
    <>
    <EditorForm title="Import an authorized transcript" submitLabel="Preview transcript" cancel={cancel}
      check={(data) => {
        const file = data.get("transcript");
        const pasted = textValue(data, "transcriptText");
        const hasFile = file instanceof File && file.size > 0;
        if (hasFile !== Boolean(pasted)) return [];
        return [{ name: "transcriptText", message: hasFile ? "Choose a file or paste text." : "Choose a file or paste a transcript." }];
      }}
      save={async (data) => {
        const file = data.get("transcript");
        const raw = file instanceof File && file.size ? await file.text() : textValue(data, "transcriptText");
        let input: Transcript;
        try {
          input = parseTranscript(raw, scene.video.videoId);
        } catch (error) {
          throw new ApiError(400, error instanceof SyntaxError ? "Enter valid transcript JSON." :
            error instanceof Error ? error.message : "Check the transcript format.");
        }
        const sourceDuration = duration();
        if (sourceDuration) input = { ...input, videoDurationMs: sourceDuration };
        setPreview({ input, result: await admin.previewSceneTranscript(scene.id, input) });
      }}>
      <InputField label="Transcript file" name="transcript" type="file" accept=".json,.srt,.vtt,application/json,text/vtt" />
      <TextAreaField label="Or paste a transcript" name="transcriptText" rows={5} key={generated} defaultValue={generated}
        hint="Use JSON, SRT, or VTT. Include existing lines with their original text and timestamps." />
    </EditorForm>
    <details className="panel">
      <summary>Transcribe authorized local media</summary>
      {job && <p role="status">{job.stage} · {job.status}</p>}
      {jobError && <p role="alert">{jobError}</p>}
      {job?.status === "completed" && <button type="button" className="button" onClick={() => setGenerated(job.result ?? "")}>Use output in transcript preview</button>}
      {job?.status === "failed" && <button type="button" className="button" onClick={() => {
        void admin.retryTranscription(scene.id, job.id).then(setJob).catch(() => setJobError("Could not retry this job."));
      }}>Retry transcription</button>}
      {!activeJob && <EditorForm title="Optional local transcription" submitLabel="Queue transcription" save={async (data) => {
        setJobError("");
        await admin.queueTranscription(scene.id, data).then(setJob);
      }}>
        <InputField name="media" label="Authorized audio or video (up to 8 MiB)" type="file" accept="audio/*,video/mp4,video/webm" required />
        <SelectField name="language" label="Spoken language" required><option value="en">English</option><option value="ko">Korean</option></SelectField>
        <label className="admin-check"><input type="checkbox" name="authorized" value="true" required /> I’m authorized to process this file.</label>
        <p>Generated text and timestamps require manual review. Subtitle import works without a transcription worker.</p>
      </EditorForm>}
    </details>
    </>
  );

  const rows = [...preview.input.cues].sort((a, b) => a.startMs - b.startMs);
  const start = (page - 1) * 12;
  const lastPage = Math.ceil(rows.length / 12);
  const warnings = new Map<number, string[]>();
  for (const { cue, message } of preview.result.warnings) {
    warnings.set(cue, [...(warnings.get(cue) ?? []), message]);
  }

  return (
    <EditorForm title="Review transcript" submitLabel="Confirm import" cancel={cancel}
      save={async (data) => {
        if (!data.has("approveTranscript")) throw new ApiError(400, "Confirm that you reviewed this transcript before saving.");
        onImported(await admin.importSceneTranscript(scene.id, { ...preview.input, approval: preview.result.approval }));
      }}>
      <p role="status">{preview.result.added} new dialogues · {preview.result.dialogueCount} total · {warnings.size} cues to review</p>
      <p>Resulting scene range {formatVideoTime(preview.result.scene.video.startMs, true)}–{formatVideoTime(preview.result.scene.video.endMs, true)}. Existing exercises and progress are kept.</p>
      {preview.input.videoDurationMs === undefined && <p className="admin-muted">Source duration is unavailable. Review the proposed range against the video before confirming.</p>}
      <label className="admin-check"><input type="checkbox" name="approveTranscript" required /> I reviewed this transcript and approve saving it to the draft.</label>
      <div className="admin-dialogue-scroll">
        <table className="admin-dialogue-table">
          <caption>Transcript preview</caption>
          <thead><tr><th scope="col">Order</th><th scope="col">Time</th><th scope="col">Speaker</th><th scope="col">Dialogue</th><th scope="col">Review</th></tr></thead>
          <tbody>
            {rows.slice(start, start + 12).map((cue, index) => (
              <tr key={start + index}>
                <td>{start + index + 1}</td>
                <td>{formatVideoTime(cue.startMs, true)}–{formatVideoTime(cue.endMs, true)}</td>
                <td>{cue.speaker || "—"}</td><td>{cue.text}</td>
                <td>{warnings.get(start + index + 1)?.join(" ") || "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="admin-actions">
        <button className="button" type="button" disabled={page === 1} onClick={() => setPage(page - 1)}>Previous</button>
        <span>Page {page} of {lastPage}</span>
        <button className="button" type="button" disabled={page === lastPage} onClick={() => setPage(page + 1)}>Next</button>
        <button className="button" type="button" onClick={() => { setPreview(undefined); setPage(1); }}>Choose another transcript</button>
      </div>
    </EditorForm>
  );
}
