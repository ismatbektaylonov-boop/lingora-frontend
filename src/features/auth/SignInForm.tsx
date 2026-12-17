"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { FieldErrorsProvider, firstEditable, InputField, useFormValidation } from "@/components/form-validation";
import { ApiError, type Learner, type LingoraApi } from "@/api/client";

export function SignInForm({
  api,
  onSession,
}: {
  api: LingoraApi;
  onSession: (user: Learner) => void;
}) {
  const [creating, setCreating] = useState(false);
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState("");
  const { errors, validate, showFieldErrors, clearField, clear } = useFormValidation(pending);
  const formRef = useRef<HTMLFormElement>(null);
  const switchedMode = useRef(false);

  useEffect(() => {
    if (switchedMode.current && formRef.current) {
      firstEditable(formRef.current)?.focus();
      switchedMode.current = false;
    }
  }, [creating]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const formElement = event.currentTarget;
    setMessage("");
    const form = validate(formElement);
    if (!form) return;
    const credentials = {
      email: String(form.get("email")).trim(),
      password: String(form.get("password")),
    };
    setPending(true);
    try {
      onSession(
        creating
          ? await api.register({
              ...credentials,
              name: String(form.get("name")),
            })
          : await api.signIn(credentials),
      );
    } catch (error) {
      if (creating && error instanceof ApiError && error.status === 409) {
        showFieldErrors(formElement, [{ name: "email", message: "This email is already registered. Sign in or use another email." }]);
      } else {
        setMessage(error instanceof ApiError ? error.message : "Couldn’t reach Lingora. Try again.");
      }
    } finally {
      setPending(false);
    }
  }

  return (
    <section className="auth-layout">
      <div className="auth-intro">
        <p className="eyebrow">Your listening practice</p>
        <h1>{creating ? "Start learning with scenes." : "Welcome back."}</h1>
        <p>
          Listen to a scene, write what you hear, and pick up where you left
          off.
        </p>
      </div>
      <div className="panel auth-panel">
        <h2>{creating ? "Create an account" : "Sign in"}</h2>
        <form
          ref={formRef}
          method="post"
          noValidate
          aria-busy={pending}
          onInput={(event) => clearField(event.target)}
          onSubmit={(event) => void submit(event)}
        >
          <FieldErrorsProvider errors={errors}>
            {creating && (
              <InputField
                label="Name"
                name="name"
                autoComplete="name"
                required
                minLength={2}
                maxLength={80}
                disabled={pending}
              />
            )}
            <InputField
              label="Email"
              name="email"
              type="email"
              autoComplete="email"
              required
              maxLength={254}
              disabled={pending}
            />
            <InputField
              label="Password"
              name="password"
              type="password"
              autoComplete={creating ? "new-password" : "current-password"}
              minLength={creating ? 15 : undefined}
              maxLength={128}
              hint={creating ? "Use at least 15 characters." : undefined}
              required
              disabled={pending}
            />
          </FieldErrorsProvider>
          {message && (
            <p role="alert" className="notice">
              {message}
            </p>
          )}
          <button className="button primary" disabled={pending}>
            {pending ? "Please wait…" : creating ? "Create account" : "Sign in"}
          </button>
        </form>
        <button
          type="button"
          className="link-button"
          disabled={pending}
          onClick={() => {
            switchedMode.current = true;
            clear();
            setCreating(!creating);
            setMessage("");
          }}
        >
          {creating
            ? "Already have an account? Sign in"
            : "New to Lingora? Create an account"}
        </button>
      </div>
    </section>
  );
}
