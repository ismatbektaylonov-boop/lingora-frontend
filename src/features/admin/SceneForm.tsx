"use client";

import { InputField, SelectField, TextAreaField } from "@/components/form-validation";
import { FeedbackState } from "@/components/FeedbackState";
import Link from "next/link";
import { useCallback, useRef, useState } from "react";
import type { AdminCategory, AdminLanguage, AdminScene, SceneInput, VideoMetadata } from "@/api/admin";
import { SegmentFields, VideoPreview } from "./VideoPreview";
import type { YouTubeControls } from "@/features/video/YouTubePlayer";
import { youtubeVideoId } from "@/features/video/youtube";
import { useLearnerSession } from "@/features/auth/LearnerSession";
import { EditorForm, ResourceView, contentSlug, numberValue, textValue, useAdminResource } from "./admin-ui";

interface SceneFormProps {
  scene?: AdminScene;
  batch?: { count: number; source: string };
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
  batch,
  cancel,
  save,
  languages,
  categories,
}: SceneFormProps & { languages: AdminLanguage[]; categories: AdminCategory[] }) {
  const { api: { admin } } = useLearnerSession();
  const [lookup, setLookup] = useState<VideoMetadata>();
  const [lookupError, setLookupError] = useState("");
  const [loadingMetadata, setLoadingMetadata] = useState(false);
  const [languageId, setLanguageId] = useState(scene?.languageId ?? "");
  const [source, setSource] = useState(scene?.video.videoId ?? batch?.source ?? "");
  const videoId = youtubeVideoId(source);
  const preview = useRef<YouTubeControls>(null);
  const [segment, setSegment] = useState({
    startMs: String(scene?.video.startMs ?? 0),
    endMs: scene ? String(scene.video.endMs) : "",
  });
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
      title={batch ? "Batch draft settings" : scene ? "Edit scene" : "New scene"}
      submitLabel={batch ? `Import ${batch.count} candidates` : scene ? "Save scene" : "Create draft"}
      cancel={cancel}
      conflicts={{ "Scene slug already exists.": "slug" }}
      check={(data) => [
        ...(!youtubeVideoId(textValue(data, "videoId"))
          ? [{ name: "videoId", message: "Enter a YouTube video URL or a valid 11-character ID." }]
          : []),
        ...(numberValue(data, "endMs") <= numberValue(data, "startMs")
          ? [{ name: "endMs", message: "Clip end must be after clip start." }]
          : []),
      ]}
      save={async (data) => {
        const id = youtubeVideoId(textValue(data, "videoId"));
        if (!id) return;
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
          video: { provider: "YOUTUBE", videoId: id, startMs, endMs },
          sourceAttribution: textValue(data, "sourceAttribution") || null,
          rightsConfirmed: scene?.rightsConfirmed ?? false,
        });
      }}
    >
      <div className="admin-grid">
        <InputField label={batch ? "Fallback title for manual lookup" : "Title"} name="title" required maxLength={160} defaultValue={scene?.title} />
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
        <InputField label="YouTube URL or video ID" name="videoId" required
          maxLength={2048} value={source} onChange={(event) => { setSource(event.target.value); setLookup(undefined); setLookupError(""); }}
          hint={videoId ? `Video ID ${videoId}` : "Paste a YouTube watch, share, Shorts, or embed link."} />
        <button type="button" className="button" disabled={!videoId || loadingMetadata} onClick={async () => {
          setLoadingMetadata(true);
          setLookupError("");
          try { setLookup(await admin.lookupVideo(source)); }
          catch { setLookupError("Metadata lookup failed. You can complete the review manually."); }
          finally { setLoadingMetadata(false); }
        }}>{loadingMetadata ? "Checking YouTube…" : "Check YouTube metadata"}</button>
        {lookupError && <p role="status">{lookupError}</p>}
        {lookup?.videoId === videoId && lookup && <div role="status">
          <p>{lookup.status === "manual" ? "API key unavailable. Review metadata and playback manually." : `YouTube status: ${lookup.status}`}</p>
          {lookup.title && <p>{lookup.title} · {lookup.channel ?? "Channel unavailable"}</p>}
          {lookup.license && <p>Reported license: {lookup.license}. Verify reuse permission separately.</p>}
          {lookup.captions !== null && <p>Captions {lookup.captions ? "available" : "unavailable"}</p>}
          {lookup.durationMs !== null && <button type="button" className="button" onClick={() =>
            setSegment({ startMs: "0", endMs: String(lookup.durationMs) })}>Use source duration</button>}
          {lookup.recommendedLength === false && <p>Recommended source length is 1–5 minutes. You can still review this candidate.</p>}
        </div>}
        {videoId && <VideoPreview key={videoId} videoId={videoId} controls={preview} />}
        <SegmentFields label="Clip" values={segment} onChange={setSegment} controls={() => preview.current} />
        <TextAreaField label="Source attribution" name="sourceAttribution" rows={2} maxLength={2000} defaultValue={scene?.sourceAttribution ?? ""} />
        <p className="admin-muted">Record embedding, transcript, and translation rights in publication review after saving.</p>
      </fieldset>
    </EditorForm>
  );
}
