"use client";

import {
  createContext,
  useContext,
  useEffect,
  useId,
  useRef,
  useState,
  type ComponentProps,
  type ReactNode,
} from "react";

type Control = HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement;
export type FieldIssue = { name: string; message: string; index?: number };
export type FormCheck = (data: FormData) => FieldIssue[];
type FieldErrors = Record<string, string>;

const FieldErrorsContext = createContext<FieldErrors>({});

function fields(form: HTMLFormElement): Control[] {
  return Array.from(form.elements).filter(
    (field): field is Control =>
      (field instanceof HTMLInputElement || field instanceof HTMLSelectElement ||
        field instanceof HTMLTextAreaElement) &&
      Boolean(field.id && field.name) && field.willValidate,
  );
}

function fieldMessage(field: Control) {
  const { validity, value } = field;
  const length = field instanceof HTMLSelectElement ? -1 : field.maxLength;
  const minimum = field instanceof HTMLSelectElement ? -1 : field.minLength;
  const isPassword = field instanceof HTMLInputElement && field.type === "password";
  const textLength = isPassword ? value.length : value.trim().length;

  if (validity.badInput) return "Enter a number.";
  if (validity.valueMissing || (field.required && !isPassword && !value.trim())) {
    return field instanceof HTMLSelectElement ? "Select an option." : "This field is required.";
  }
  if (validity.typeMismatch) {
    return field instanceof HTMLInputElement && field.type === "email"
      ? "Enter a valid email address."
      : "Enter a valid URL.";
  }
  if (validity.patternMismatch) return field.dataset.formatHint ?? "Use the format shown for this field.";
  if (minimum > 0 && value && textLength < minimum) return `Enter at least ${minimum} characters.`;
  if (length >= 0 && (validity.tooLong || value.length > length)) return `Enter no more than ${length} characters.`;
  if (validity.rangeUnderflow || validity.rangeOverflow) return field.validationMessage;
  if (validity.stepMismatch) return "Enter a whole number.";
  if (!validity.valid) return field.validationMessage;
}

export function useFormValidation(pending = false) {
  const [errors, setErrors] = useState<FieldErrors>({});
  const focusTarget = useRef<Control | null>(null);

  useEffect(() => {
    if (!pending && focusTarget.current) {
      focusTarget.current.focus();
      focusTarget.current = null;
    }
  }, [errors, pending]);

  function showErrors(controls: Control[], issues: FieldErrors) {
    focusTarget.current = controls.find((field) => issues[field.id]) ?? null;
    setErrors(issues);
  }

  function errorsById(controls: Control[], issues: FieldIssue[]) {
    const result: FieldErrors = {};
    for (const { name, index = 0, message } of issues) {
      const field = controls.filter((control) => control.name === name)[index];
      if (field) result[field.id] ??= message;
    }
    return result;
  }

  function showFieldErrors(form: HTMLFormElement, issues: FieldIssue[]) {
    // Server responses may arrive while the form's fieldset is disabled.
    const controls = Array.from(form.elements).filter(
      (field): field is Control =>
        field instanceof HTMLInputElement || field instanceof HTMLSelectElement ||
        field instanceof HTMLTextAreaElement,
    );
    const mapped = errorsById(controls, issues);
    if (!Object.keys(mapped).length) return false;
    showErrors(controls, mapped);
    return true;
  }

  function validate(form: HTMLFormElement, check?: FormCheck) {
    const controls = fields(form);
    const issues: FieldErrors = {};
    for (const field of controls) {
      const message = fieldMessage(field);
      if (message) issues[field.id] = message;
    }
    const data = new FormData(form);
    const allIssues = Object.keys(issues).length ? issues : errorsById(controls, check?.(data) ?? []);
    showErrors(controls, allIssues);
    return Object.keys(allIssues).length ? undefined : data;
  }

  function clearField(target: EventTarget) {
    if (!(target instanceof HTMLElement) || !errors[target.id]) return;
    setErrors((current) => {
      const next = { ...current };
      delete next[target.id];
      return next;
    });
  }

  function clear() {
    focusTarget.current = null;
    setErrors({});
  }

  return { errors, validate, showFieldErrors, clearField, clear };
}

export function FieldErrorsProvider({ errors, children }: { errors: FieldErrors; children: ReactNode }) {
  return <FieldErrorsContext.Provider value={errors}>{children}</FieldErrorsContext.Provider>;
}

interface FieldOptions {
  label: string;
  hint?: string;
  formatHint?: string;
}

function useField(id: string | undefined, hint: string | undefined, description: string | undefined) {
  const generated = useId();
  const fieldId = id ?? generated;
  const error = useContext(FieldErrorsContext)[fieldId];
  const describedBy = [description, hint && `${fieldId}-hint`, error && `${fieldId}-error`].filter(Boolean).join(" ");
  return {
    error,
    attributes: { id: fieldId, "aria-invalid": error ? true as const : undefined, "aria-describedby": describedBy || undefined },
  };
}

function FieldLayout({ id, label, hint, error, children }: FieldOptions & {
  id: string;
  error?: string;
  children: ReactNode;
}) {
  return (
    <div className="form-field" data-invalid={error ? "" : undefined}>
      <label htmlFor={id}>{label}</label>
      {children}
      {hint && <p id={`${id}-hint`} className="form-field-hint">{hint}</p>}
      {error && <p id={`${id}-error`} className="form-field-error">{error}</p>}
    </div>
  );
}

export function InputField({ label, hint, formatHint, ...props }: ComponentProps<"input"> & FieldOptions) {
  const { attributes, error } = useField(props.id, hint, props["aria-describedby"]);
  return (
    <FieldLayout id={attributes.id} label={label} hint={hint} error={error}>
      <input {...props} {...attributes} data-format-hint={formatHint} />
    </FieldLayout>
  );
}

export function TextAreaField({ label, hint, formatHint, ...props }: ComponentProps<"textarea"> & FieldOptions) {
  const { attributes, error } = useField(props.id, hint, props["aria-describedby"]);
  return (
    <FieldLayout id={attributes.id} label={label} hint={hint} error={error}>
      <textarea {...props} {...attributes} data-format-hint={formatHint} />
    </FieldLayout>
  );
}

export function SelectField({ label, hint, formatHint, ...props }: ComponentProps<"select"> & FieldOptions) {
  const { attributes, error } = useField(props.id, hint, props["aria-describedby"]);
  return (
    <FieldLayout id={attributes.id} label={label} hint={hint} error={error}>
      <select {...props} {...attributes} data-format-hint={formatHint} />
    </FieldLayout>
  );
}

export function firstEditable(container: ParentNode) {
  return container.querySelector<Control>(
    "input:not([type=hidden]):not([readonly]):enabled, select:enabled, textarea:not([readonly]):enabled",
  );
}

export function useEditorTrigger() {
  const trigger = useRef<HTMLButtonElement | null>(null);
  return {
    remember(button: HTMLButtonElement) {
      trigger.current = button;
    },
    restore() {
      const button = trigger.current;
      trigger.current = null;
      requestAnimationFrame(() => button?.focus());
    },
  };
}
