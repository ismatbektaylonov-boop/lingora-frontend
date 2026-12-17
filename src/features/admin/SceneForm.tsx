"use client";

import { InputField, SelectField, TextAreaField } from "@/components/form-validation";
import { FeedbackState } from "@/components/FeedbackState";
import Link from "next/link";
import { useCallback, useState } from "react";
import type { AdminCategory, AdminLanguage, AdminScene, SceneInput } from "@/api/admin";
import { useLearnerSession } from "@/features/auth/LearnerSession";
import { EditorForm, ResourceView, contentSlug, numberValue, textValue, useAdminResource } from "./admin-ui";

interface SceneFormProps {
  scene?: AdminScene;
  cancel: () => void;
  save: (input: SceneInput) => Promise<void>;
}

export function SceneForm(props: SceneFormProps) {
  const { api: { admin } } = useLearnerSession();
  const load = useCallback((signal: AbortSignal) => admin.loadSceneReferences(signal), [admin]);
  const { result, reload } = useAdminResource(load);
  return (
    <ResourceView result={result} retry={reload} resource="languages and categories" cancel={props.cancel}>
      {([languages, categories]) => (
        <SceneFields {...props} languages={languages} categories={categories} />
      )}
    </ResourceView>
  );
}

function SceneFields({
  scene,
  cancel,
  save,
  languages,
  categories,
}: SceneFormProps & { languages: AdminLanguage[]; categories: AdminCategory[] }) {
  const [languageId, setLanguageId] = useState(scene?.languageId ?? "");
  const language = languages.find((item) => item.id === languageId);
  if (!languages.length || !categories.length) {
    return (
      <FeedbackState
        kind="empty"
        heading="h3"
        title="A scene needs a language and a category"
        description="Create the missing catalog items before adding the scene."
      >
        {!languages.length && <Link className="button secondary" href="/admin/languages">Manage languages</Link>}
        {!categories.length && <Link className="button secondary" href="/admin/categories">Manage categories</Link>}
        <button className="button" type="button" onClick={cancel}>Cancel</button>
      </FeedbackState>
    );
  }
  return (
    <EditorForm
      title={scene ? "Edit scene" : "New scene"}
      submitLabel={scene ? "Save scene" : "Create draft"}
      cancel={cancel}
      conflicts={{ "Scene slug already exists.": "slug" }}
      check={(data) => numberValue(data, "endMs") <= numberValue(data, "startMs")
        ? [{ name: "endMs", message: "Clip end must be after clip start." }]
        : []}
      save={async (data) => {
        const slug = textValue(data, "slug");
        const startMs = numberValue(data, "startMs");
        const endMs = numberValue(data, "endMs");

        await save({
          title: textValue(data, "title"),
          ...(!scene?.publishedAt && slug ? { slug } : {}),
          description: textValue(data, "description") || null,
          languageId,
          categoryId: textValue(data, "categoryId"),
          level: textValue(data, "level"),
          thumbnailUrl: textValue(data, "thumbnailUrl") || null,
          video: { provider: "YOUTUBE", videoId: textValue(data, "videoId"), startMs, endMs },
          sourceAttribution: textValue(data, "sourceAttribution") || null,
          rightsConfirmed: data.has("rightsConfirmed"),
        });
      }}
    >
      <div className="admin-grid">
        <InputField label="Title" name="title" required maxLength={160} defaultValue={scene?.title} />
        <InputField label={scene ? "Slug" : "Slug (optional)"} name="slug" pattern={contentSlug} formatHint="Use lowercase letters, numbers, and single hyphens." required={!!scene} maxLength={120} readOnly={!!scene?.publishedAt} defaultValue={scene?.slug} placeholder="Generated from the title" />
        <SelectField label="Language" name="languageId" required value={languageId} onChange={(event) => setLanguageId(event.target.value)}>
            <option value="">Select language</option>
            {languages.map((item) => <option key={item.id} value={item.id}>{item.name}{item.isActive ? "" : " (inactive)"}</option>)}
          </SelectField>
        <SelectField label="Level"
            key={languageId}
            name="level"
            required
            disabled={!language}
            defaultValue={languageId === scene?.languageId ? scene?.level : ""}
          >
            <option value="">Select level</option>
            {language?.levels.map(({ code, label }) => <option key={code} value={code}>{code} · {label}</option>)}
          </SelectField>
        <SelectField label="Category" name="categoryId" required defaultValue={scene?.categoryId ?? ""}>
            <option value="">Select category</option>
            {categories.map((item) => <option key={item.id} value={item.id}>{item.name}{item.isActive ? "" : " (inactive)"}</option>)}
          </SelectField>
        <InputField label="Thumbnail URL" name="thumbnailUrl" type="url" pattern="https?://.+" formatHint="Enter an HTTP or HTTPS URL." maxLength={2048} defaultValue={scene?.thumbnailUrl ?? ""} />
      </div>
      <TextAreaField label="Description" name="description" rows={3} maxLength={4000} defaultValue={scene?.description ?? ""} />
      <fieldset className="admin-repeat">
        <legend>Video clip</legend>
        <div className="admin-grid">
          <InputField label="YouTube video ID" name="videoId" required formatHint="Enter the 11-character video ID." pattern={"[A-Za-z0-9_\\-]{11}"} maxLength={11} defaultValue={scene?.video.videoId} />
          <InputField label="Clip start (ms)" name="startMs" type="number" min={0} max={Number.MAX_SAFE_INTEGER} required defaultValue={scene?.video.startMs ?? 0} />
          <InputField label="Clip end (ms)" name="endMs" type="number" min={1} max={Number.MAX_SAFE_INTEGER} required defaultValue={scene?.video.endMs} />
        </div>
        <TextAreaField label="Source attribution" name="sourceAttribution" rows={2} maxLength={2000} defaultValue={scene?.sourceAttribution ?? ""} />
        <label className="admin-check">
          <input name="rightsConfirmed" type="checkbox" defaultChecked={scene?.rightsConfirmed} />
          Usage rights confirmed
        </label>
      </fieldset>
    </EditorForm>
  );
}
