"use client";

import { useState, type FormEvent } from "react";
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

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const form = new FormData(event.currentTarget);
    const credentials = {
      email: String(form.get("email")),
      password: String(form.get("password")),
    };
    setPending(true);
    setMessage("");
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
      setMessage(
        error instanceof ApiError
          ? error.message
          : "Couldn’t reach Lingora. Try again.",
      );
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
        <form onSubmit={(event) => void submit(event)}>
          {creating && (
            <label>
              Name
              <input
                name="name"
                autoComplete="name"
                required
                minLength={2}
                maxLength={80}
              />
            </label>
          )}
          <label>
            Email
            <input name="email" type="email" autoComplete="email" required />
          </label>
          <label>
            Password
            <input
              name="password"
              type="password"
              autoComplete={creating ? "new-password" : "current-password"}
              minLength={creating ? 15 : undefined}
              maxLength={128}
              required
            />
          </label>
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
