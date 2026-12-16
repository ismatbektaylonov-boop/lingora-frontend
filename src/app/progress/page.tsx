"use client";

import { useLearnerSession } from "@/features/auth/LearnerSession";
import { RequireSession } from "@/features/auth/RequireSession";
import { ProgressPage } from "@/features/progress/ProgressPage";

export default function Progress() {
  const { api } = useLearnerSession();

  return (
    <RequireSession returnTo="/progress">
      <ProgressPage api={api} />
    </RequireSession>
  );
}
