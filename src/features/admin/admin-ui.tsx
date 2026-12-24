"use client";

import { FeedbackState } from "@/components/FeedbackState";
import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  FieldErrorsProvider,
  firstEditable,
  useFormValidation,
  type FormCheck,
} from "@/components/form-validation";
import { ApiError, type Pagination } from "@/api/client";

export const contentSlug = "[a-z0-9]+(?:-[a-z0-9]+)*";
export const languageCode = "[a-z]{2,8}(?:-[a-z0-9]{1,8})*";
export const levelCode = "[A-Za-z][A-Za-z0-9]*(?:_[A-Za-z0-9]+)*";

export function publicationReadinessLabel(ready: boolean) {
  return ready ? "Ready" : "Needs review";
}

type Resource<T> =
  | { status: "loading" }
  | { status: "error"; message: string }
  | { status: "ready"; data: T };

export function useAdminResource<T>(load: (signal: AbortSignal) => Promise<T>) {
  const [revision, setRevision] = useState(0);
  const [response, setResponse] = useState<{
    load: typeof load;
    revision: number;
    result: Resource<T>;
  }>();
  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal).then(
      (data) => {
        if (!controller.signal.aborted)
          setResponse({ load, revision, result: { status: "ready", data } });
      },
      (error: unknown) => {
        if (!controller.signal.aborted) {
          const message = error instanceof ApiError ? error.message : "Check your connection and try again.";
          setResponse({ load, revision, result: { status: "error", message } });
        }
      },
    );
    return () => controller.abort();
  }, [load, revision]);

  const result: Resource<T> = response?.load === load && response.revision === revision
    ? response.result
    : { status: "loading" };
  return { result, reload: () => setRevision((value) => value + 1) };
}

export function ResourceView<T>({
  result,
  retry,
  resource,
  heading = "h3",
  cancel,
  children,
}: {
  result: Resource<T>;
  retry: () => void;
  resource: string;
  heading?: "h3" | "h4";
  cancel?: () => void;
  children: (data: T) => ReactNode;
}) {
  if (result.status === "loading") {
    return (
      <FeedbackState kind="loading" title={`Loading ${resource}…`}>
        {cancel && <button className="button" type="button" onClick={cancel}>Cancel</button>}
      </FeedbackState>
    );
  }
  if (result.status === "error") {
    return (
      <FeedbackState
        kind="error"
        heading={heading}
        title={`Couldn’t load ${resource}`}
        description={result.message}
      >
        <button className="button primary" type="button" onClick={retry}>Try again</button>
        {cancel && <button className="button" type="button" onClick={cancel}>Cancel</button>}
      </FeedbackState>
    );
  }
  return children(result.data);
}

export function useAdminAction() {
  const lock = useRef(false);
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState("");

  async function run(action: () => Promise<void>) {
    if (lock.current) return;
    lock.current = true;
    setPending(true);
    setMessage("");
    try {
      await action();
    } catch (error) {
      setMessage(error instanceof Error && !(error instanceof TypeError)
        ? error.message
        : "Couldn’t confirm the change. Reload the list before trying again.");
    } finally {
      lock.current = false;
      setPending(false);
    }
  }

  return { pending, message, run, clearError: () => setMessage("") };
}

export function EditorForm({
  title,
  submitLabel,
  cancel,
  save,
  check,
  conflicts,
  children,
}: {
  title: string;
  submitLabel: string;
  cancel?: () => void;
  save: (data: FormData) => Promise<void>;
  check?: FormCheck;
  conflicts?: Readonly<Record<string, string>>;
  children: ReactNode;
}) {
  const { pending, message, run, clearError } = useAdminAction();
  const { errors, validate, clearField, showFieldErrors } = useFormValidation(pending);
  const form = useRef<HTMLFormElement>(null);

  useEffect(() => {
    if (form.current) firstEditable(form.current)?.focus();
  }, []);

  return (
    <form
      ref={form}
      className="panel admin-editor"
      method="post"
      noValidate
      aria-busy={pending}
      onInput={(event) => clearField(event.target)}
      onSubmit={(event) => {
        event.preventDefault();
        if (pending) return;
        clearError();
        const data = validate(event.currentTarget, check);
        if (!data) return;
        const formElement = event.currentTarget;
        void run(async () => {
          try {
            await save(data);
          } catch (error) {
            const name = error instanceof ApiError && error.status === 409 && conflicts &&
              Object.hasOwn(conflicts, error.message) ? conflicts[error.message] : undefined;
            if (!name || !(error instanceof ApiError) ||
                !showFieldErrors(formElement, [{ name, message: error.message }])) {
              throw error;
            }
          }
        });
      }}
    >
      <h3>{title}</h3>
      <fieldset disabled={pending} className="admin-editor-fields">
        <FieldErrorsProvider errors={errors}>{children}</FieldErrorsProvider>
        {message && <p className="notice" role="alert">{message}</p>}
        <div className="admin-actions">
          <button type="submit" className="button primary">{pending ? "Saving…" : submitLabel}</button>
          {cancel && <button type="button" className="button" onClick={cancel}>Cancel</button>}
        </div>
      </fieldset>
    </form>
  );
}

export function AdminPagination({ pagination, onPage }: {
  pagination: Pagination;
  onPage: (page: number) => void;
}) {
  const { page, totalPages, total } = pagination;
  if (totalPages < 2 && page === 1) return null;
  return (
    <nav className="admin-pagination" aria-label="Pagination">
      <button className="button" type="button" disabled={page <= 1} onClick={() => onPage(page - 1)}>
        Previous
      </button>
      <span>Page {page} of {Math.max(1, totalPages)} · {total} items</span>
      <button className="button" type="button" disabled={page >= totalPages || page >= 10000} onClick={() => onPage(page + 1)}>
        Next
      </button>
    </nav>
  );
}

export function EditableRows<T>({
  initial,
  minimum = 0,
  empty,
  label,
  rowLabel,
  children,
}: {
  initial: T[];
  minimum?: number;
  empty: () => T;
  label: string;
  rowLabel: string;
  children: (value: T) => ReactNode;
}) {
  const [rows, setRows] = useState(() => initial.map((value, key) => ({ value, key })));
  const nextKey = useRef(initial.length);
  const group = useRef<HTMLFieldSetElement>(null);
  const addButton = useRef<HTMLButtonElement>(null);
  const nextFocus = useRef<number | "add" | undefined>(undefined);

  useEffect(() => {
    const key = nextFocus.current;
    if (key === undefined) return;
    nextFocus.current = undefined;
    const row = key === "add" ? null : group.current?.querySelector(`[data-row-key="${key}"]`);
    (row ? firstEditable(row) : addButton.current)?.focus();
  }, [rows]);

  return (
    <fieldset className="admin-repeat" ref={group}>
      <legend>{label}</legend>
      {rows.map(({ value, key }, index) => (
        <div className="admin-repeat-row" key={key} data-row-key={key}>
          <div className="admin-grid">{children(value)}</div>
          <button
            className="button"
            type="button"
            disabled={rows.length <= minimum}
            aria-label={`Remove ${rowLabel.toLowerCase()} ${index + 1}`}
            onClick={() => {
              nextFocus.current = (rows[index + 1] ?? rows[index - 1])?.key ?? "add";
              setRows((current) => current.filter((row) => row.key !== key));
            }}
          >
            Remove
          </button>
        </div>
      ))}
      <button className="button" type="button" ref={addButton} onClick={() => {
        const row = { value: empty(), key: nextKey.current++ };
        nextFocus.current = row.key;
        setRows((current) => [...current, row]);
      }}>
        Add {rowLabel.toLowerCase()}
      </button>
    </fieldset>
  );
}

export function textValue(data: FormData, field: string) {
  return String(data.get(field) ?? "").trim();
}

export function numberValue(data: FormData, field: string) {
  return Number(textValue(data, field));
}

export function duplicateFields(
  data: FormData,
  name: string,
  message: string,
  normalize: (value: string) => string = (value) => value,
) {
  const seen = new Set<string>();
  return data.getAll(name).flatMap((entry, index) => {
    const value = normalize(String(entry).trim());
    if (seen.has(value)) return [{ name, index, message }];
    seen.add(value);
    return [];
  });
}
