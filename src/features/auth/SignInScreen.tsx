"use client";

import { FeedbackState } from "@/components/FeedbackState";
import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { SessionLoading, useLearnerSession } from "./LearnerSession";
import { SignInForm } from "./SignInForm";

export function SignInScreen({ returnTo }: { returnTo?: string }) {
  const router = useRouter();
  const { api, session, acceptSession } = useLearnerSession();

  useEffect(() => {
    if (session.state === "signedIn") {
      router.replace(returnTo ?? (session.learner.role === "ADMIN" ? "/admin" : "/scenes"));
    }
  }, [returnTo, router, session]);

  if (session.state === "checking") return <SessionLoading />;
  if (session.state === "signedIn") {
    return (
      <FeedbackState kind="loading" title="Opening your next page…" />
    );
  }
  return <SignInForm api={api} onSession={acceptSession} />;
}
