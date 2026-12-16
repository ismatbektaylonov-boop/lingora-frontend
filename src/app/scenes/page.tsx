"use client";

import { useLearnerSession } from "@/features/auth/LearnerSession";
import { SceneCatalog } from "@/features/catalog/SceneCatalog";

export default function Scenes() {
  const { api } = useLearnerSession();
  return <SceneCatalog api={api} />;
}
