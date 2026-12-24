"use client";

import { useEditorTrigger } from "@/components/form-validation";
import Link from "next/link";
import { useCallback, useRef, useState } from "react";
import type { AdminScene, SceneReview, SceneStatus, SceneTransition } from "@/api/admin";
import { useLearnerSession } from "@/features/auth/LearnerSession";
import { ResourceView, useAdminAction, useAdminResource } from "./admin-ui";
import { DialoguesAdmin } from "./DialoguesAdmin";
import { SceneForm } from "./SceneForm";
import { formatVideoTime } from "@/features/video/youtube";
import { SceneReviewPanel } from "./SceneReview";
import { SceneStatusLabel } from "./ScenesAdmin";

const availableActions: Record<SceneStatus, SceneTransition[]> = {
  DRAFT: ["publish", "archive"],
  PUBLISHED: ["unpublish", "archive"],
  ARCHIVED: ["restore"],
};
const actionLabels: Record<SceneTransition, string> = {
  publish: "Publish",
  unpublish: "Unpublish",
  archive: "Archive",
  restore: "Restore as draft",
};

export function SceneAdminDetail({ id }: { id: string }) {
  const { api: { admin } } = useLearnerSession();
  const load = useCallback((signal: AbortSignal) => Promise.all([admin.getScene(id, signal), admin.getSceneReview(id, signal)]), [admin, id]);
  const { result, reload } = useAdminResource(load);

  return (
    <section className="admin-section">
      <Link className="admin-back" href="/admin">← All scenes</Link>
      <ResourceView result={result} retry={reload} resource="the scene">
        {([scene, review]) => <SceneWorkspace initialScene={scene} initialReview={review} reload={reload} />}
      </ResourceView>
    </section>
  );
}

function SceneWorkspace({ initialScene, initialReview, reload }: { initialScene: AdminScene; initialReview: SceneReview; reload: () => void }) {
  const { api: { admin } } = useLearnerSession();
  const [scene, setScene] = useState(initialScene);
  const [review, setReview] = useState(initialReview);
  const [editing, setEditing] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const editorTrigger = useEditorTrigger();
  const [dialogueBusy, setDialogueBusy] = useState(false);
  const [reviewRefreshing, setReviewRefreshing] = useState(false);
  const [feedback, setFeedback] = useState("");
  const { pending, message, run, clearError } = useAdminAction();
  const draft = scene.status === "DRAFT";

  async function refreshReview() {
    setReviewRefreshing(true);
    try {
      setReview(await admin.getSceneReview(scene.id));
    } catch {
      reload();
    } finally {
      setReviewRefreshing(false);
    }
  }

  function transition(action: SceneTransition) {
    setFeedback("");
    void run(async () => {
      const updated = await admin.transitionScene(scene.id, action);
      heading.current?.focus();
      setScene(updated);
      await refreshReview();
      setFeedback(`Scene status changed to ${updated.status.toLowerCase()}.`);
    });
  }

  return (
    <>
      <div className="admin-section-head">
        <h2 ref={heading} tabIndex={-1}>{scene.title}</h2>
        <SceneStatusLabel status={scene.status} />
      </div>
      {feedback && <p className="admin-success" role="status">{feedback}</p>}
      {message && <p className="notice" role="alert">{message}</p>}
      {editing ? (
        <SceneForm
          scene={scene}
          cancel={() => {
            setEditing(false);
            editorTrigger.restore();
          }}
          save={async (input) => {
            setScene(await admin.updateScene(scene.id, input));
            await refreshReview();
            heading.current?.focus();
            setEditing(false);
            setFeedback("Scene saved.");
          }}
        />
      ) : (
        <div className="panel admin-scene-summary">
          <dl className="admin-grid">
            <div><dt>Slug</dt><dd>{scene.slug}</dd></div>
            <div><dt>Level</dt><dd>{scene.level}</dd></div>
            <div><dt>Video</dt><dd>{scene.video.videoId} · {formatVideoTime(scene.video.startMs, true)}–{formatVideoTime(scene.video.endMs, true)}</dd></div>
            <div><dt>Usage rights</dt><dd>{review.rights?.embeddingVerified && review.rights.transcriptVerified && review.rights.translationVerified ? "Verified" : "Awaiting review"}</dd></div>
          </dl>
          {scene.description && <p>{scene.description}</p>}
          {scene.sourceAttribution && <p className="admin-muted">{scene.sourceAttribution}</p>}
          {!draft && <p className="admin-muted">Return this scene to draft to edit existing details or dialogue lines.</p>}
          <div className="admin-actions">
            {draft && (
              <button className="button" type="button" disabled={pending || dialogueBusy} onClick={(event) => {
                editorTrigger.remember(event.currentTarget);
                clearError();
                setFeedback("");
                setEditing(true);
              }}>Edit scene</button>
            )}
            {availableActions[scene.status].map((action) => (
              <button
                className={action === "publish" ? "button featured" : "button"}
                type="button"
                key={action}
                disabled={pending || dialogueBusy || reviewRefreshing || (action === "publish" && !review.ready)}
                onClick={() => transition(action)}
              >
                {actionLabels[action]}
              </button>
            ))}
            <button className="button" type="button" disabled={pending || dialogueBusy} onClick={reload}>Refresh scene</button>
            {scene.status === "PUBLISHED" && (
              <Link className="button" href={`/lesson/${encodeURIComponent(scene.slug)}`}>Open lesson</Link>
            )}
          </div>
        </div>
      )}
      <SceneReviewPanel key={review.revision} scene={scene} review={review} admin={admin} saved={setReview} refreshing={reviewRefreshing} />
      <DialoguesAdmin
        scene={scene}
        editable={draft && !editing && !pending && !reviewRefreshing}
        allowImport={draft && !editing && !pending && !reviewRefreshing && !!review.rights?.transcriptVerified}
        onImported={(updated) => { setScene(updated); void refreshReview(); }}
        onChanged={() => { void refreshReview(); }}
        onBusy={setDialogueBusy}
        showVideo={!editing}
      />
    </>
  );
}
