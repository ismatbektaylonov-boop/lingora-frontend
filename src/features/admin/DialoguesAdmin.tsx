"use client";

import { InputField, TextAreaField, useEditorTrigger } from "@/components/form-validation";
import { FeedbackState } from "@/components/FeedbackState";
import { useCallback, useRef, useState } from "react";
import { ApiError } from "@/api/client";
import type { AdminDialogue, AdminScene, DialogueInput } from "@/api/admin";
import { DialogueTimeline } from "./DialogueTimeline";
import { SegmentFields, VideoPreview } from "./VideoPreview";
import type { YouTubeControls } from "@/features/video/YouTubePlayer";
import { formatVideoTime } from "@/features/video/youtube";
import { useLearnerSession } from "@/features/auth/LearnerSession";
import {
  EditableRows,
  EditorForm,
  ResourceView,
  duplicateFields,
  languageCode,
  numberValue,
  textValue,
  useAdminAction,
  useAdminResource,
} from "./admin-ui";

export function DialoguesAdmin({
  scene,
  editable,
  allowImport,
  onImported,
  onBusy,
  showVideo,
}: {
  scene: AdminScene;
  editable: boolean;
  allowImport: boolean;
  onImported: (scene: AdminScene) => void;
  onBusy: (busy: boolean) => void;
  showVideo: boolean;
}) {
  const { api: { admin } } = useLearnerSession();
  const [edit, setEdit] = useState<{ dialogue?: AdminDialogue }>();
  const [importing, setImporting] = useState(false);
  const editing = !!edit || importing;
  const [feedback, setFeedback] = useState("");
  const editorTrigger = useEditorTrigger();
  const heading = useRef<HTMLHeadingElement>(null);
  const preview = useRef<YouTubeControls>(null);
  const { pending, message, run, clearError } = useAdminAction();
  const load = useCallback((signal: AbortSignal) => admin.loadSceneDialogues(scene.id, signal), [admin, scene.id]);
  const { result, reload } = useAdminResource(load);

  function close() {
    setEdit(undefined);
    setImporting(false);
    onBusy(false);
  }

  function start(button: HTMLButtonElement, dialogue?: AdminDialogue) {
    editorTrigger.remember(button);
    clearError();
    setFeedback("");
    setEdit({ dialogue });
    onBusy(true);
  }

  function change(action: () => Promise<unknown>, success: string) {
    setFeedback("");
    void run(async () => {
      onBusy(true);
      try {
        await action();
        heading.current?.focus();
        reload();
        setFeedback(success);
      } finally {
        onBusy(false);
      }
    });
  }

  return (
    <section className="admin-section admin-dialogues" aria-labelledby="admin-dialogues-title">
      <div className="admin-section-head">
        <h3 id="admin-dialogues-title" ref={heading} tabIndex={-1}>Dialogues</h3>
        <div className="admin-actions">
          {editable && (
            <button className="button primary" type="button" disabled={editing || pending || result.status !== "ready"} onClick={(event) => start(event.currentTarget)}>
              New dialogue
            </button>
          )}
          {allowImport && (
            <button className="button" type="button" disabled={editing || pending || result.status !== "ready"} onClick={(event) => {
              editorTrigger.remember(event.currentTarget);
              clearError();
              setFeedback("");
              setImporting(true);
              onBusy(true);
            }}>
              Import transcript
            </button>
          )}
        </div>
      </div>
      {feedback && <p className="admin-success" role="status">{feedback}</p>}
      {message && <p className="notice" role="alert">{message}</p>}
      {importing && allowImport && (
        <EditorForm
          title="Import an authorized transcript"
          submitLabel="Import dialogue exercises"
          cancel={() => {
            close();
            editorTrigger.restore();
          }}
          check={(data) => {
            const file = data.get("transcript");
            const pasted = textValue(data, "transcriptText");
            if (file instanceof File && file.size && pasted) {
              return [{ name: "transcriptText", message: "Choose a file or paste the JSON." }];
            }
            return pasted || (file instanceof File && file.size)
              ? []
              : [{ name: "transcriptText", message: "Choose a transcript file or paste JSON." }];
          }}
          save={async (data) => {
            const file = data.get("transcript");
            const pasted = textValue(data, "transcriptText");
            let input: object;
            try {
              const raw = file instanceof File && file.size ? await file.text() : pasted;
              const parsed: unknown = JSON.parse(raw);
              if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error();
              input = parsed;
            } catch {
              throw new ApiError(400, "Enter valid transcript JSON.");
            }
            const { scene: updated, added, dialogueCount } = await admin.importSceneTranscript(scene.id, input);
            onImported(updated);
            close();
            heading.current?.focus();
            reload();
            setFeedback(`Added ${added} dialogue exercises. ${dialogueCount} total.`);
          }}
        >
          <InputField
            label="Transcript JSON"
            name="transcript"
            type="file"
            accept=".json,application/json"
          />
          <TextAreaField
            label="Or paste transcript JSON"
            name="transcriptText"
            rows={5}
            hint="Include the video ID and timed cues for the full transcript, including all existing lines. Existing progress is preserved."
          />
        </EditorForm>
      )}
      {showVideo && <VideoPreview key={scene.video.videoId} videoId={scene.video.videoId} controls={preview} />}
      <ResourceView result={result} retry={reload} resource="dialogues" heading="h4">
        {(items) => (
          <>
            {showVideo && (
              <DialogueTimeline dialogues={items} scene={scene.video}
                play={(segment) => preview.current?.play(segment) ?? false} />
            )}
            {edit && editable && (
              <DialogueForm
                key={edit.dialogue?.id ?? "new"}
                dialogue={edit.dialogue}
                video={scene.video}
                controls={() => preview.current}
                nextOrder={items.reduce((order, item) => Math.max(order, item.order), 0) + 1}
                nextStart={items.reduce((end, item) => Math.max(end, item.endMs), scene.video.startMs)}
                cancel={() => {
                  close();
                  editorTrigger.restore();
                }}
                save={async (input) => {
                  if (edit.dialogue) await admin.updateDialogue(edit.dialogue.id, input);
                  else await admin.createDialogue(scene.id, input);
                  close();
                  heading.current?.focus();
                  reload();
                  setFeedback("Dialogue saved.");
                }}
              />
            )}
            {items.length ? (
              <>
                {editable && (
                  <div className="admin-actions">
                    <button
                      className="button"
                      type="button"
                      disabled={pending || editing}
                      onClick={() => change(
                        () => admin.reorderDialogues(
                          scene.id,
                          [...items].sort((left, right) => left.startMs - right.startMs).map(({ id }) => id),
                        ),
                        "Dialogues renumbered in playback order.",
                      )}
                    >
                      Renumber by timestamp
                    </button>
                  </div>
                )}
                <ul className="panel admin-list">
                  {items.map((dialogue) => (
                    <li key={dialogue.id}>
                      <div className="admin-list-info">
                        <h4>Line {dialogue.order}{dialogue.speaker && ` · ${dialogue.speaker}`}</h4>
                        <p className="admin-dialogue-text">{dialogue.text}</p>
                        <p>{formatVideoTime(dialogue.startMs, true)}–{formatVideoTime(dialogue.endMs, true)}</p>
                        {(dialogue.hint || dialogue.translations.length > 0) && (
                          <details className="admin-dialogue-details">
                            <summary>
                              Hint and translations<span className="sr-only">{` for line ${dialogue.order}`}</span>
                            </summary>
                            {dialogue.hint && <p>{dialogue.hint}</p>}
                            {dialogue.translations.map(({ languageCode, text }) => (
                              <p key={languageCode}><strong>{languageCode}</strong> · <span lang={languageCode}>{text}</span></p>
                            ))}
                          </details>
                        )}
                      </div>
                      {editable && (
                        <div className="admin-actions">
                          <button className="button" type="button" disabled={pending || editing} onClick={(event) => start(event.currentTarget, dialogue)}>
                            Edit <span className="sr-only">line {dialogue.order}</span>
                          </button>
                          <button
                            className="button admin-danger"
                            type="button"
                            disabled={pending || editing}
                            onClick={() => {
                              if (window.confirm(`Delete dialogue line ${dialogue.order}?`)) {
                                change(() => admin.deleteDialogue(dialogue.id), "Dialogue deleted.");
                              }
                            }}
                          >
                            Delete <span className="sr-only">line {dialogue.order}</span>
                          </button>
                        </div>
                      )}
                    </li>
                  ))}
                </ul>
              </>
            ) : (
              !edit && (
                <FeedbackState
                  kind="empty"
                  heading="h4"
                  title="No dialogues yet"
                  description={editable ? "Add the first line and its timestamps to build the lesson." : undefined}
                />
              )
            )}
          </>
        )}
      </ResourceView>
    </section>
  );
}

function DialogueForm({ dialogue, video, nextOrder, nextStart, controls, cancel, save }: {
  dialogue?: AdminDialogue;
  video: AdminScene["video"];
  nextOrder: number;
  nextStart: number;
  controls: () => YouTubeControls | null;
  cancel: () => void;
  save: (input: DialogueInput) => Promise<void>;
}) {
  const [segment, setSegment] = useState({
    startMs: dialogue ? String(dialogue.startMs) : nextStart < video.endMs ? String(nextStart) : "",
    endMs: dialogue ? String(dialogue.endMs) : "",
  });
  return (
    <EditorForm
      title={dialogue ? `Edit line ${dialogue.order}` : "New dialogue"}
      submitLabel="Save dialogue"
      cancel={cancel}
      conflicts={{
        "Dialogue order already exists in this scene.": "order",
        "Dialogue timestamps overlap another dialogue in the scene.": "startMs",
      }}
      check={(data) => [
        ...(numberValue(data, "endMs") <= numberValue(data, "startMs")
          ? [{ name: "endMs", message: "Dialogue end must be after its start." }]
          : []),
        ...duplicateFields(data, "translationCode", "Use a different language code for each translation.", (code) => code.toLowerCase()),
      ]}
      save={async (data) => {
        const startMs = numberValue(data, "startMs");
        const endMs = numberValue(data, "endMs");

        const translations = data.getAll("translationText");
        await save({
          order: numberValue(data, "order"),
          speaker: textValue(data, "speaker") || null,
          startMs,
          endMs,
          text: String(data.get("text") ?? ""),
          hint: textValue(data, "hint") || null,
          translations: data.getAll("translationCode").map((code, index) => ({
            languageCode: String(code).trim().toLowerCase(),
            text: String(translations[index]),
          })),
        });
      }}
    >
      <div className="admin-grid">
        <InputField label="Order" name="order" type="number" min={1} max={Number.MAX_SAFE_INTEGER} required defaultValue={dialogue?.order ?? nextOrder} />
        <InputField label="Speaker" name="speaker" maxLength={100} defaultValue={dialogue?.speaker ?? ""} />
      </div>
      <p className="admin-muted">Scene clip {formatVideoTime(video.startMs, true)}–{formatVideoTime(video.endMs, true)}</p>
      <SegmentFields label="Dialogue" values={segment} onChange={setSegment} controls={controls} bounds={video} />
      <TextAreaField label="Dialogue text" name="text" rows={3} required maxLength={4000} defaultValue={dialogue?.text} />
      <TextAreaField label="Hint" name="hint" rows={2} maxLength={2000} defaultValue={dialogue?.hint ?? ""} />
      <EditableRows label="Translations" rowLabel="Translation" initial={dialogue?.translations ?? []} empty={() => ({ languageCode: "", text: "" })}>
        {(translation) => (
          <>
            <InputField label="Language code" name="translationCode" required pattern={languageCode} formatHint="Use a lowercase language code, such as ko or en." maxLength={35} placeholder="ko" defaultValue={translation.languageCode} />
            <TextAreaField label="Translation text" name="translationText" rows={2} required maxLength={4000} defaultValue={translation.text} />
          </>
        )}
      </EditableRows>
    </EditorForm>
  );
}
