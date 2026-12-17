"use client";

import { FeedbackState } from "@/components/FeedbackState";
import {
  createContext,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react";
import { createLingoraApi } from "@/api/browser";
import { ApiError, type Learner, type LingoraApi } from "@/api/client";
import { LearnerShell } from "@/components/LearnerShell";

type Session =
  | { state: "checking" | "guest" | "unavailable" }
  | { state: "signedIn"; learner: Learner };

const SessionContext = createContext<{
  api: LingoraApi;
  session: Session;
  acceptSession: (learner: Learner) => void;
  retrySession: () => void;
} | null>(null);

export function useLearnerSession() {
  const context = useContext(SessionContext);
  if (!context) throw new Error("Learner session provider is missing.");
  return context;
}

export function SessionLoading() {
  return (
    <FeedbackState kind="loading" title="Checking your session…" />
  );
}

export function LearnerSession({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session>({ state: "checking" });
  const [sessionRetry, setSessionRetry] = useState(0);
  const [signingOut, setSigningOut] = useState(false);
  const [signOutError, setSignOutError] = useState("");
  const [api] = useState(() =>
    createLingoraApi(() => {
      setSession((current) =>
        current.state === "signedIn" ? { state: "guest" } : current,
      );
    }),
  );

  useEffect(() => {
    let active = true;
    void api.restoreSession().then(
      (learner) => {
        if (active) {
          setSession(learner ? { state: "signedIn", learner } : { state: "guest" });
        }
      },
      () => {
        if (active) setSession({ state: "unavailable" });
      },
    );
    return () => {
      active = false;
    };
  }, [api, sessionRetry]);

  function acceptSession(learner: Learner) {
    setSignOutError("");
    setSession({ state: "signedIn", learner });
  }

  function retrySession() {
    setSession({ state: "checking" });
    setSessionRetry((value) => value + 1);
  }

  async function signOut() {
    setSigningOut(true);
    setSignOutError("");
    try {
      await api.signOut();
      setSession({ state: "guest" });
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) {
        setSession({ state: "guest" });
      } else {
        setSignOutError("Sign-out could not be confirmed. Please try again.");
      }
    } finally {
      setSigningOut(false);
    }
  }

  return (
    <SessionContext.Provider value={{ api, session, acceptSession, retrySession }}>
      <LearnerShell
        learner={session.state === "signedIn" ? session.learner : undefined}
        checkingSession={session.state === "checking"}
        signingOut={signingOut}
        signOutError={signOutError}
        onSignOut={signOut}
      >
        {children}
      </LearnerShell>
    </SessionContext.Provider>
  );
}
