"use client";

import { FeedbackState } from "@/components/FeedbackState";
import { useCallback, useState, type ReactNode } from "react";
import type { AdminCategory, AdminLanguage } from "@/api/admin";
import type { Page } from "@/api/client";
import { useLearnerSession } from "@/features/auth/LearnerSession";
import {
  AdminPagination,
  EditableRows,
  EditorForm,
  ResourceView,
  TextAreaField,
  contentSlug,
  languageCode,
  levelCode,
  numberValue,
  textValue,
  useAdminResource,
} from "./admin-ui";

type Reference = { id: string; name: string; isActive: boolean };

function ReferenceManager<T extends Reference>({
  label,
  plural,
  loadPage,
  describe,
  editor,
}: {
  label: string;
  plural: string;
  loadPage: (page: number, signal: AbortSignal) => Promise<Page<T>>;
  describe: (item: T) => ReactNode;
  editor: (item: T | undefined, close: () => void, saved: () => void) => ReactNode;
}) {
  const [page, setPage] = useState(1);
  const [edit, setEdit] = useState<{ item?: T }>();
  const [saved, setSaved] = useState(false);
  const load = useCallback((signal: AbortSignal) => loadPage(page, signal), [loadPage, page]);
  const { result, reload } = useAdminResource(load);

  function start(item?: T) {
    setSaved(false);
    setEdit({ item });
  }

  function finish() {
    if (!edit?.item) setPage(1);
    setEdit(undefined);
    setSaved(true);
    reload();
  }

  return (
    <section className="admin-section">
      <div className="admin-section-head">
        <h2>{plural}</h2>
        <button className="button primary" type="button" disabled={!!edit} onClick={() => start()}>
          New {label}
        </button>
      </div>
      {saved && <p className="admin-success" role="status">Changes saved.</p>}
      {edit && editor(edit.item, () => setEdit(undefined), finish)}
      <ResourceView result={result} retry={reload} resource={plural.toLowerCase()}>
        {({ items, pagination }) => (
          <>
            {items.length === 0 ? (
              <FeedbackState
                kind="empty"
                heading="h3"
                title={page > 1 ? `No ${plural.toLowerCase()} on this page` : `No ${plural.toLowerCase()} yet`}
                description={page === 1 ? `Create a ${label} to make it available in the scene editor.` : undefined}
              >
                {page > 1 && (
                  <button className="button" type="button" onClick={() => setPage(1)}>Back to first page</button>
                )}
              </FeedbackState>
            ) : (
              <ul className="panel admin-list">
                {items.map((item) => (
                  <li key={item.id}>
                    <div className="admin-list-info">
                      <h3>{item.name}</h3>
                      <p>{describe(item)}</p>
                    </div>
                    <div className="admin-actions">
                      <span className="admin-status" data-status={item.isActive ? "active" : "inactive"}>
                        {item.isActive ? "Active" : "Inactive"}
                      </span>
                      <button className="button" type="button" disabled={!!edit} onClick={() => start(item)}>
                        Edit <span className="sr-only">{item.name}</span>
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
            <AdminPagination pagination={pagination} onPage={setPage} />
          </>
        )}
      </ResourceView>
    </section>
  );
}

export function LanguagesAdmin() {
  const { api: { admin } } = useLearnerSession();
  const load = useCallback((page: number, signal: AbortSignal) =>
    admin.listLanguages(page, signal), [admin]);

  return (
    <ReferenceManager<AdminLanguage>
      label="language"
      plural="Languages"
      loadPage={load}
      describe={(item) => `${item.nativeName} · ${item.code} · ${item.levels.map((level) => level.code).join(", ")}`}
      editor={(item, close, saved) => (
        <EditorForm
          key={item?.id ?? "new"}
          title={item ? `Edit ${item.name}` : "New language"}
          submitLabel="Save language"
          cancel={close}
          save={async (data) => {
            const labels = data.getAll("levelLabel");
            const orders = data.getAll("levelOrder");
            const input = {
              name: textValue(data, "name"),
              nativeName: textValue(data, "nativeName"),
              isActive: data.has("isActive"),
              levels: data.getAll("levelCode").map((code, index) => ({
                code: String(code).trim().toUpperCase(),
                label: String(labels[index]).trim(),
                sortOrder: Number(orders[index]),
              })).sort((left, right) => left.sortOrder - right.sortOrder),
            };
            if (item) await admin.updateLanguage(item.id, input);
            else await admin.createLanguage({ ...input, code: textValue(data, "code") });
            saved();
          }}
        >
          <div className="admin-grid">
            <label>Name<input name="name" required maxLength={100} defaultValue={item?.name} /></label>
            <label>Native name<input name="nativeName" required maxLength={100} defaultValue={item?.nativeName} /></label>
            <label>Language code<input name="code" required pattern={languageCode} placeholder="en" maxLength={35} readOnly={!!item} defaultValue={item?.code} /></label>
          </div>
          <EditableRows
            label="Difficulty levels"
            rowLabel="Level"
            minimum={1}
            initial={item?.levels ?? [{ code: "", label: "", sortOrder: 1 }]}
            empty={() => ({ code: "", label: "", sortOrder: 0 })}
          >
            {(level) => (
              <>
                <label>Level code<input name="levelCode" required pattern={levelCode} maxLength={32} placeholder="A1" defaultValue={level.code} /></label>
                <label>Level label<input name="levelLabel" required maxLength={80} defaultValue={level.label} /></label>
                <label>Sort order<input name="levelOrder" type="number" min={1} required defaultValue={level.sortOrder || undefined} /></label>
              </>
            )}
          </EditableRows>
          <label className="admin-check"><input name="isActive" type="checkbox" defaultChecked={item?.isActive ?? true} />Active</label>
        </EditorForm>
      )}
    />
  );
}

export function CategoriesAdmin() {
  const { api: { admin } } = useLearnerSession();
  const load = useCallback((page: number, signal: AbortSignal) =>
    admin.listCategories(page, signal), [admin]);

  return (
    <ReferenceManager<AdminCategory>
      label="category"
      plural="Categories"
      loadPage={load}
      describe={(item) => `${item.slug} · Sort order ${item.sortOrder}`}
      editor={(item, close, saved) => (
        <EditorForm
          key={item?.id ?? "new"}
          title={item ? `Edit ${item.name}` : "New category"}
          submitLabel="Save category"
          cancel={close}
          save={async (data) => {
            const input = {
              name: textValue(data, "name"),
              slug: textValue(data, "slug"),
              description: textValue(data, "description") || null,
              imageUrl: textValue(data, "imageUrl") || null,
              sortOrder: numberValue(data, "sortOrder"),
              isActive: data.has("isActive"),
            };
            if (item) await admin.updateCategory(item.id, input);
            else await admin.createCategory(input);
            saved();
          }}
        >
          <div className="admin-grid">
            <label>Name<input name="name" required maxLength={100} defaultValue={item?.name} /></label>
            <label>Slug<input name="slug" required pattern={contentSlug} placeholder="daily-life" maxLength={120} defaultValue={item?.slug} /></label>
            <label>Sort order<input name="sortOrder" type="number" min={0} max={Number.MAX_SAFE_INTEGER} required defaultValue={item?.sortOrder ?? 0} /></label>
            <label>Image URL<input name="imageUrl" type="url" maxLength={2048} defaultValue={item?.imageUrl ?? ""} /></label>
          </div>
          <TextAreaField label="Description" name="description" rows={3} maxLength={2000} defaultValue={item?.description ?? ""} />
          <label className="admin-check"><input name="isActive" type="checkbox" defaultChecked={item?.isActive ?? true} />Active</label>
        </EditorForm>
      )}
    />
  );
}
