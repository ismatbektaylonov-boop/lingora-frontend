"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { SessionLoading, useLearnerSession } from "./LearnerSession";
import { SignInForm } from "./SignInForm";

export function SignInScreen({ returnTo }: { returnTo: string }) {
  const router = useRouter();
  const { api, session, acceptSession } = useLearnerSession();

  useEffect(() => {
    if (session.state === "signedIn") router.replace(returnTo);
  }, [returnTo, router, session.state]);

  if (session.state === "checking") return <SessionLoading />;
  if (session.state === "signedIn") {
    return (
      <p className="panel empty-state" role="status">
        Opening your next page…
      </p>
    );
  }
  return <SignInForm api={api} onSession={acceptSession} />;
}
