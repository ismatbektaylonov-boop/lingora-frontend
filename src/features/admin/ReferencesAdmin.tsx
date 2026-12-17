"use client";

import { InputField, TextAreaField, useEditorTrigger } from "@/components/form-validation";
import { FeedbackState } from "@/components/FeedbackState";
import { useCallback, useEffect, useId, useRef, useState, type ReactNode } from "react";
import type { AdminCategory, AdminLanguage } from "@/api/admin";
import type { Page } from "@/api/client";
import { useLearnerSession } from "@/features/auth/LearnerSession";
import {
  AdminPagination,
  EditableRows,
  EditorForm,
  ResourceView,
  contentSlug,
  duplicateFields,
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
  const editorTrigger = useEditorTrigger();
  const heading = useRef<HTMLHeadingElement>(null);
  const headingId = useId();
  const load = useCallback((signal: AbortSignal) => loadPage(page, signal), [loadPage, page]);
  const { result, reload } = useAdminResource(load);

  useEffect(() => {
    if (saved) heading.current?.focus();
  }, [saved]);

  function start(button: HTMLButtonElement, item?: T) {
    editorTrigger.remember(button);
    setSaved(false);
    setEdit({ item });
  }

  function finish() {
    if (!edit?.item) setPage(1);
    setEdit(undefined);
    setSaved(true);
    reload();
  }

  function changePage(nextPage: number) {
    heading.current?.focus();
    setPage(nextPage);
  }

  return (
    <section className="admin-section" aria-labelledby={headingId}>
      <div className="admin-section-head">
        <h2 id={headingId} ref={heading} tabIndex={-1}>{plural}</h2>
        <button className="button primary" type="button" disabled={!!edit} onClick={(event) => start(event.currentTarget)}>
          New {label}
        </button>
      </div>
      {saved && <p className="admin-success" role="status">Changes saved.</p>}
      {edit && editor(edit.item, () => {
        setEdit(undefined);
        editorTrigger.restore();
      }, finish)}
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
                  <button className="button" type="button" onClick={() => changePage(1)}>Back to first page</button>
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
                      <button className="button" type="button" disabled={!!edit} onClick={(event) => start(event.currentTarget, item)}>
                        Edit <span className="sr-only">{item.name}</span>
                      </button>
                    </div>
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
          conflicts={{ "Language code already exists.": "code" }}
          check={(data) => [
            ...duplicateFields(data, "levelCode", "Use a different code for each level.", (code) => code.toUpperCase()),
            ...duplicateFields(data, "levelOrder", "Use a different sort order for each level.", (order) => String(Number(order))),
          ]}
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
            <InputField label="Name" name="name" required maxLength={100} defaultValue={item?.name} />
            <InputField label="Native name" name="nativeName" required maxLength={100} defaultValue={item?.nativeName} />
            <InputField label="Language code" name="code" required pattern={languageCode} formatHint="Use a lowercase language code, such as en or en-us." placeholder="en" maxLength={35} readOnly={!!item} defaultValue={item?.code} />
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
                <InputField label="Level code" name="levelCode" required pattern={levelCode} formatHint="Begin with a letter and use letters, numbers, or single underscores." maxLength={32} placeholder="A1" defaultValue={level.code} />
                <InputField label="Level label" name="levelLabel" required maxLength={80} defaultValue={level.label} />
                <InputField label="Sort order" name="levelOrder" type="number" min={1} max={Number.MAX_SAFE_INTEGER} required defaultValue={level.sortOrder || undefined} />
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
          conflicts={{ "Category slug already exists.": "slug" }}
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
            <InputField label="Name" name="name" required maxLength={100} defaultValue={item?.name} />
            <InputField label="Slug" name="slug" required pattern={contentSlug} formatHint="Use lowercase letters, numbers, and single hyphens." placeholder="daily-life" maxLength={120} defaultValue={item?.slug} />
            <InputField label="Sort order" name="sortOrder" type="number" min={0} max={Number.MAX_SAFE_INTEGER} required defaultValue={item?.sortOrder ?? 0} />
            <InputField label="Image URL" name="imageUrl" type="url" pattern="https?://.+" formatHint="Enter an HTTP or HTTPS URL." maxLength={2048} defaultValue={item?.imageUrl ?? ""} />
          </div>
          <TextAreaField label="Description" name="description" rows={3} maxLength={2000} defaultValue={item?.description ?? ""} />
          <label className="admin-check"><input name="isActive" type="checkbox" defaultChecked={item?.isActive ?? true} />Active</label>
        </EditorForm>
      )}
    />
  );
}
