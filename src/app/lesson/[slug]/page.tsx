"use client";

import { use } from "react";
import { useLearnerSession } from "@/features/auth/LearnerSession";
import { RequireSession } from "@/features/auth/RequireSession";
import { LessonPage } from "@/features/lesson/LessonPage";

export default function Lesson({ params }: PageProps<"/lesson/[slug]">) {
  const { slug } = use(params);
  const { api } = useLearnerSession();

  return (
    <RequireSession returnTo={`/lesson/${encodeURIComponent(slug)}`}>
      <LessonPage key={slug} api={api} slug={slug} />
    </RequireSession>
  );
}
