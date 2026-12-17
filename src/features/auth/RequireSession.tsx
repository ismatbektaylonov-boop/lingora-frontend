"use client";

import { FeedbackState } from "@/components/FeedbackState";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, type ReactNode } from "react";
import { SessionLoading, useLearnerSession } from "./LearnerSession";

export function RequireSession({
  children,
  returnTo,
}: {
  children: ReactNode;
  returnTo: string;
}) {
  const router = useRouter();
  const { session, retrySession } = useLearnerSession();
  const signInHref = `/sign-in?${new URLSearchParams({ returnTo })}`;

  useEffect(() => {
    if (session.state === "guest") router.replace(signInHref);
  }, [router, session.state, signInHref]);

  if (session.state === "signedIn") return children;
  if (session.state === "checking") return <SessionLoading />;
  if (session.state === "unavailable") {
    return (
      <FeedbackState
        kind="error"
        heading="h1"
        title="Couldn’t check your session"
        description="Check your connection and try again, or sign in again."
      >
        <button className="button primary" onClick={retrySession}>
          Try again
        </button>
        <Link className="button" href={signInHref}>
          Sign in
        </Link>
      </FeedbackState>
    );
  }

  return (
    <FeedbackState kind="loading" title="Opening sign-in…" />
  );
}
