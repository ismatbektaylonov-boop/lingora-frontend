"use client";

import { InputField, TextAreaField } from "@/components/form-validation";
import type { AdminApi, AdminScene, ReviewChecks, SceneReview } from "@/api/admin";
import { EditorForm, publicationReadinessLabel, textValue } from "./admin-ui";

const reviewLabels: Record<keyof ReviewChecks, string> = {
  metadata: "Metadata matches the source",
  transcriptCompleteness: "All spoken sections are covered and intentional silence is preserved",
  timingAccuracy: "Dialogue start and end points match the audio",
  language: "Dialogue language is correct",
  difficulty: "Difficulty matches the selected level",
  translationReview: "Translations were reviewed, or none are supplied",
  playback: "Video loads, seeks, pauses, and resumes in Lingora",
};

const keys = Object.keys(reviewLabels) as (keyof ReviewChecks)[];

export function SceneReviewPanel({ scene, review, admin, saved, refreshing }: {
  scene: AdminScene; review: SceneReview; admin: AdminApi; saved: (review: SceneReview) => void;
  refreshing: boolean;
}) {
  const rights = review.rights;
  return (
    <details className="panel admin-section" aria-busy={refreshing}>
      <summary>Rights and publication review · {refreshing ? "Checking…" : publicationReadinessLabel(review.ready)}</summary>
      {!refreshing && review.blockers.length > 0 && <ul>{review.blockers.map((blocker) => <li key={blocker}>{blocker}</li>)}</ul>}
      {!refreshing && scene.status === "DRAFT" && (
        <EditorForm title="Review this draft" submitLabel="Save review"
          save={async (data) => {
            const checks = Object.fromEntries(keys.map((key) => [key, data.has(key)])) as ReviewChecks;
            saved(await admin.saveSceneReview(scene.id, { revision: review.revision, checks, rights: {
              sourceUrl: textValue(data, "sourceUrl"), creator: textValue(data, "creator"),
              licenseType: textValue(data, "licenseType"), licenseUrl: textValue(data, "licenseUrl"),
              attribution: textValue(data, "attribution"), verifiedOn: textValue(data, "verifiedOn"),
              embeddingEvidence: textValue(data, "embeddingEvidence"), transcriptEvidence: textValue(data, "transcriptEvidence"),
              embeddingVerified: data.has("embeddingVerified"), transcriptVerified: data.has("transcriptVerified"),
              translationVerified: data.has("translationVerified"),
            } }));
          }}>
          <div className="admin-grid">
            <InputField name="sourceUrl" label="Source URL" type="url" required defaultValue={rights?.sourceUrl ?? `https://www.youtube.com/watch?v=${scene.video.videoId}`} />
            <InputField name="creator" label="Original creator" required maxLength={200} defaultValue={rights?.creator} />
            <InputField name="licenseType" label="License type" required maxLength={100} defaultValue={rights?.licenseType} />
            <InputField name="licenseUrl" label="License or permission URL" type="url" required defaultValue={rights?.licenseUrl} />
            <InputField name="verifiedOn" label="Verification date" type="date" required defaultValue={rights?.verifiedOn.slice(0, 10)} />
          </div>
          <TextAreaField name="attribution" label="Public attribution" required maxLength={1000} defaultValue={rights?.attribution} />
          <TextAreaField name="embeddingEvidence" label="Embedding permission evidence" required maxLength={2000} defaultValue={rights?.embeddingEvidence} />
          <TextAreaField name="transcriptEvidence" label="Transcript and translation permission evidence" required maxLength={2000} defaultValue={rights?.transcriptEvidence} />
          <fieldset className="admin-repeat">
            <legend>Rights verified independently</legend>
            <label className="admin-check"><input type="checkbox" name="embeddingVerified" defaultChecked={rights?.embeddingVerified} /> Video embedding</label>
            <label className="admin-check"><input type="checkbox" name="transcriptVerified" defaultChecked={rights?.transcriptVerified} /> Transcript reuse</label>
            <label className="admin-check"><input type="checkbox" name="translationVerified" defaultChecked={rights?.translationVerified} /> Translation reuse or no translations supplied</label>
          </fieldset>
          <fieldset className="admin-repeat">
            <legend>Manual checks</legend>
            {keys.map((key) => <label className="admin-check" key={key}><input type="checkbox" name={key} defaultChecked={review.checks?.[key]} /> {reviewLabels[key]}</label>)}
          </fieldset>
        </EditorForm>
      )}
    </details>
  );
}
