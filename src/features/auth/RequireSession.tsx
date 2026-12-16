"use client";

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
      <section className="panel empty-state">
        <h1>Couldn’t check your session</h1>
        <p>Check your connection and try again.</p>
        <button className="button primary" onClick={retrySession}>
          Try again
        </button>
        <Link className="button" href={signInHref}>
          Sign in
        </Link>
      </section>
    );
  }

  return (
    <p className="panel empty-state" role="status">
      Opening sign-in…
    </p>
  );
}
