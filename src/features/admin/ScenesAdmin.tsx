"use client";

import { InputField, SelectField, TextAreaField, useEditorTrigger } from "@/components/form-validation";
import { FeedbackState } from "@/components/FeedbackState";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useRef, useState } from "react";
import type { CandidateResult, ReadinessFilter, SceneStatus } from "@/api/admin";
import { useLearnerSession } from "@/features/auth/LearnerSession";
import { AdminPagination, publicationReadinessLabel, ResourceView, textValue, useAdminResource } from "./admin-ui";
import { SceneForm } from "./SceneForm";

const statusLabels: Record<SceneStatus, string> = {
  DRAFT: "Draft",
  PUBLISHED: "Published",
  ARCHIVED: "Archived",
};

export function SceneStatusLabel({ status }: { status: SceneStatus }) {
  return <span className="admin-status" data-status={status.toLowerCase()}>{statusLabels[status]}</span>;
}

export function ScenesAdmin() {
  const router = useRouter();
  const { api: { admin } } = useLearnerSession();
  const [page, setPage] = useState(1);
  const [filters, setFilters] = useState<{ search: string; status: SceneStatus | ""; readiness: ReadinessFilter }>({ search: "", status: "", readiness: "" });
  const [batchSources, setBatchSources] = useState("");
  const [activeBatch, setActiveBatch] = useState<string[]>([]);
  const [batchResults, setBatchResults] = useState<CandidateResult[]>([]);
  const [creating, setCreating] = useState(false);
  const editorTrigger = useEditorTrigger();
  const searchField = useRef<HTMLInputElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const filtered = Boolean(filters.search || filters.status || filters.readiness);
  const load = useCallback((signal: AbortSignal) => admin.listScenes(page, filters, signal), [admin, filters, page]);
  const { result, reload } = useAdminResource(load);

  function changePage(nextPage: number) {
    heading.current?.focus();
    setPage(nextPage);
  }

  return (
    <section className="admin-section" aria-labelledby="admin-scenes-title">
      <div className="admin-section-head">
        <h2 id="admin-scenes-title" ref={heading} tabIndex={-1}>Scenes</h2>
        <button className="button primary" type="button" disabled={creating} onClick={(event) => {
          editorTrigger.remember(event.currentTarget);
          setActiveBatch([]);
          setCreating(true);
        }}>New scene</button>
      </div>
      <details className="panel">
        <summary>Batch candidate intake</summary>
        <TextAreaField name="batchSources" label="YouTube URLs or IDs, one per line" rows={4} value={batchSources} onChange={(event) => setBatchSources(event.target.value)} />
        <p>Each candidate stays in draft for individual review.</p>
        <button type="button" className="button" disabled={creating || !batchSources.trim()} onClick={(event) => {
          editorTrigger.remember(event.currentTarget);
          setActiveBatch(batchSources.split(/\r?\n/).map((value) => value.trim()).filter(Boolean));
          setCreating(true);
        }}>Set up batch import</button>
        {!!batchResults.length && <ul>{batchResults.map(({ source, status, sceneId }, index) => (
          <li key={index}>{sceneId ? <Link href={`/admin/scenes/${sceneId}`}>{source}</Link> : source} · {status}</li>
        ))}</ul>}
      </details>
      {creating && (
        <SceneForm
          batch={activeBatch.length ? { count: activeBatch.length, source: activeBatch[0] } : undefined}
          cancel={() => {
            setCreating(false);
            editorTrigger.restore();
          }}
          save={async (input) => {
            if (activeBatch.length) {
              setBatchResults(await admin.batchCandidates(activeBatch, input));
              setActiveBatch([]);
              setBatchSources("");
              setCreating(false);
              reload();
              return;
            }
            const scene = await admin.createScene(input);
            setCreating(false);
            reload();
            router.push(`/admin/scenes/${encodeURIComponent(scene.id)}`);
          }}
        />
      )}
      <form id="admin-scene-filters" className="panel admin-filter" role="search" aria-label="Filter scenes" onReset={() => {
        setPage(1);
        setFilters({ search: "", status: "", readiness: "" });
        searchField.current?.focus();
      }} onSubmit={(event) => {
        event.preventDefault();
        const data = new FormData(event.currentTarget);
        const status = textValue(data, "status");
        const readiness = textValue(data, "readiness");
        setPage(1);
        setFilters({
          search: textValue(data, "search"),
          readiness: readiness === "ready" || readiness === "needs-review" ? readiness : "",
          status: status === "DRAFT" || status === "PUBLISHED" || status === "ARCHIVED" ? status : "",
        });
      }}>
        <InputField label="Search scenes" name="search" ref={searchField} maxLength={100} placeholder="Scene title" />
        <SelectField label="Status" name="status">
            <option value="">All statuses</option>
            <option value="DRAFT">Draft</option>
            <option value="PUBLISHED">Published</option>
            <option value="ARCHIVED">Archived</option>
          </SelectField>
        <SelectField label="Readiness" name="readiness"><option value="">All readiness states</option><option value="ready">Ready</option><option value="needs-review">Needs review</option></SelectField>
        <button className="button secondary" type="submit">Apply filters</button>
      </form>
      <ResourceView result={result} retry={reload} resource="scenes">
        {({ items, pagination }) => (
          <>
            {items.length === 0 ? (
              <FeedbackState
                kind="empty"
                heading="h3"
                title={filtered ? "No scenes match these filters" : page > 1 ? "No scenes on this page" : "No scenes yet"}
                description={
                  filtered ? "Clear the filters to see all scenes." :
                    page > 1 ? "Go back to the first page to browse scenes." : "Create a draft scene to start building a lesson."
                }
              >
                {filtered ? (
                  <button className="button secondary" type="reset" form="admin-scene-filters">Clear filters</button>
                ) : page > 1 && (
                  <button className="button" type="button" onClick={() => changePage(1)}>Back to first page</button>
                )}
              </FeedbackState>
            ) : (
              <ul className="panel admin-list">
                {items.map((scene) => (
                  <li key={scene.id}>
                    <div className="admin-list-info">
                      <h3><Link href={`/admin/scenes/${encodeURIComponent(scene.id)}`}>{scene.title}</Link></h3>
                      <p>{scene.slug} · {scene.level} · {publicationReadinessLabel(scene.readyForPublication)}</p>
                    </div>
                    <SceneStatusLabel status={scene.status} />
                  </li>
                ))}
              </ul>
            )}
            <AdminPagination pagination={pagination} onPage={changePage} />
          </>
        )}
      </ResourceView>
    </section>
  );
}
