"use client";

import { InputField, TextAreaField, useEditorTrigger } from "@/components/form-validation";
import { FeedbackState } from "@/components/FeedbackState";
import { useCallback, useRef, useState } from "react";
import { TranscriptImportForm } from "./TranscriptImportForm";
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
  onChanged,
  onBusy,
  showVideo,
}: {
  scene: AdminScene;
  editable: boolean;
  allowImport: boolean;
  onChanged?: () => void;
  onImported: (scene: AdminScene) => void;
  onBusy: (busy: boolean) => void;
  showVideo: boolean;
}) {
  const { api: { admin } } = useLearnerSession();
  const [edit, setEdit] = useState<{ dialogue?: AdminDialogue }>();
  const [importing, setImporting] = useState(false);
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [previewNotice, setPreviewNotice] = useState("");
  const [feedback, setFeedback] = useState("");
  const editorTrigger = useEditorTrigger();
  const heading = useRef<HTMLHeadingElement>(null);
  const preview = useRef<YouTubeControls>(null);
  const [playhead, setPlayhead] = useState<number | null>(null);
  const [structuralEdit, setStructuralEdit] = useState<{ dialogue: AdminDialogue; next?: AdminDialogue }>();
  const editing = !!edit || importing || !!structuralEdit;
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
        onChanged?.();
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
        <TranscriptImportForm admin={admin} scene={scene} duration={() => preview.current?.duration() ?? null}
          cancel={() => { close(); editorTrigger.restore(); }}
          onImported={({ scene: updated, added, dialogueCount }) => {
            onImported(updated);
            close();
            heading.current?.focus();
            reload();
            setFeedback(`Added ${added} dialogue exercises. ${dialogueCount} total.`);
          }}
        />
      )}
      {showVideo && <div className="admin-dialogue-player">
        <VideoPreview key={scene.video.videoId} videoId={scene.video.videoId} controls={preview} onTime={setPlayhead} />
        {previewNotice && <p role="status">{previewNotice}</p>}
      </div>}
      <ResourceView result={result} retry={reload} resource="dialogues" heading="h4">
        {(items) => {
          const query = search.trim().toLocaleLowerCase();
          const matches = items.filter(({ text, speaker }) => !query ||
            text.toLocaleLowerCase().includes(query) || speaker?.toLocaleLowerCase().includes(query));
          const pages = Math.max(1, Math.ceil(matches.length / 12));
          const currentPage = Math.min(page, pages);
          const visible = matches.slice((currentPage - 1) * 12, currentPage * 12);
          return <>
            {showVideo && (
              <details><summary>Dialogue timeline</summary>
                <DialogueTimeline dialogues={items} scene={scene.video} time={playhead}
                  seek={(ms) => preview.current?.seek(ms) ?? false}
                  play={(segment) => preview.current?.play(segment) ?? false} />
              </details>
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
                  onChanged?.();
                  heading.current?.focus();
                  reload();
                  setFeedback("Dialogue saved.");
                }}
              />
            )}
            {structuralEdit && editable && <EditorForm
              title={structuralEdit.next ? "Merge adjacent dialogues" : "Split dialogue"}
              submitLabel={structuralEdit.next ? "Merge" : "Split"}
              cancel={() => { setStructuralEdit(undefined); onBusy(false); }}
              save={async (data) => {
                const { dialogue, next } = structuralEdit;
                if (next) await admin.mergeDialogue(dialogue.id, { nextId: next.id, text: textValue(data, "text") });
                else await admin.splitDialogue(dialogue.id, { atMs: numberValue(data, "atMs"),
                  firstText: textValue(data, "text"), secondText: textValue(data, "secondText") });
                setStructuralEdit(undefined);
                onBusy(false);
                reload();
                onChanged?.();
                setFeedback(next ? "Dialogues merged." : "Dialogue split.");
              }}>
              <p>Review translations and hints again after editing. Changing the expected answer requires learners to answer that exercise again.</p>
              {!structuralEdit.next && <InputField name="atMs" label="Split at video timestamp (ms)" type="number" required
                min={structuralEdit.dialogue.startMs + 1} max={structuralEdit.dialogue.endMs - 1}
                defaultValue={playhead !== null && playhead > structuralEdit.dialogue.startMs && playhead < structuralEdit.dialogue.endMs ? playhead : undefined} />}
              <TextAreaField name="text" label={structuralEdit.next ? "Merged dialogue text" : "First dialogue text"} rows={3} required maxLength={4000} />
              {!structuralEdit.next && <TextAreaField name="secondText" label="Second dialogue text" rows={3} required maxLength={4000} />}
            </EditorForm>}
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
                <InputField label="Find dialogue by text or speaker" value={search}
                  onChange={(event) => { setSearch(event.target.value); setPage(1); }} />
                <p className="admin-muted" role="status">{matches.length} of {items.length} dialogues</p>
                {visible.length ? <div className="admin-dialogue-scroll">
                  <table className="admin-dialogue-table">
                    <caption className="sr-only">Scene dialogues</caption>
                    <thead><tr><th scope="col">Order</th><th scope="col">Speaker</th><th scope="col">Time</th><th scope="col">Dialogue</th><th scope="col">Translations</th><th scope="col">Actions</th></tr></thead>
                    <tbody>{visible.map((dialogue) => <tr key={dialogue.id}>
                      <th scope="row">{dialogue.order}</th><td>{dialogue.speaker || "—"}</td>
                      <td>{formatVideoTime(dialogue.startMs, true)}–{formatVideoTime(dialogue.endMs, true)}</td>
                      <td>{dialogue.text}{dialogue.hint && <p className="admin-muted">{dialogue.hint}</p>}</td>
                      <td>{dialogue.translations.length ? <details>
                        <summary>{dialogue.translations.map(({ languageCode }) => languageCode.toUpperCase()).join(", ")}</summary>
                        {dialogue.translations.map(({ languageCode, text }) => <p key={languageCode} lang={languageCode}>{text}</p>)}
                      </details> : "Missing"}</td>
                      <td><div className="admin-actions">
                        {showVideo && <button type="button" className="button" aria-label={`Preview line ${dialogue.order}`} onClick={() => {
                          setPreviewNotice(preview.current?.play(dialogue) ? `Previewing line ${dialogue.order}.` : "Wait for the video player.");
                        }}>Preview</button>}
                        {editable && <>
                          <button type="button" className="button" disabled={pending || editing || !!structuralEdit} onClick={() => {
                            setStructuralEdit({ dialogue }); onBusy(true);
                          }}>Split<span className="sr-only"> line {dialogue.order}</span></button>
                          <button type="button" className="button" disabled={pending || editing || !!structuralEdit ||
                            !items.some((line) => line.order === dialogue.order + 1 && line.startMs === dialogue.endMs)}
                            onClick={() => {
                              const next = items.find((line) => line.order === dialogue.order + 1);
                              if (next) { setStructuralEdit({ dialogue, next }); onBusy(true); }
                            }}>Merge with next<span className="sr-only"> after line {dialogue.order}</span></button>
                          <button type="button" className="button" disabled={pending || editing} onClick={(event) => start(event.currentTarget, dialogue)}>Edit<span className="sr-only"> line {dialogue.order}</span></button>
                          <button type="button" className="button admin-danger" disabled={pending || editing} onClick={() => {
                            if (window.confirm(`Delete dialogue line ${dialogue.order}?`)) change(() => admin.deleteDialogue(dialogue.id), "Dialogue deleted.");
                          }}>Delete<span className="sr-only"> line {dialogue.order}</span></button>
                        </>}
                      </div></td>
                    </tr>)}</tbody>
                  </table>
                </div> : <p>No matching dialogues.</p>}
                {pages > 1 && <nav className="pagination" aria-label="Dialogue pages">
                  <button className="button" type="button" disabled={currentPage === 1} onClick={() => setPage(currentPage - 1)}>Previous</button>
                  <span>Page {currentPage} of {pages}</span>
                  <button className="button" type="button" disabled={currentPage === pages} onClick={() => setPage(currentPage + 1)}>Next</button>
                </nav>}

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
          </>;
        }}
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
