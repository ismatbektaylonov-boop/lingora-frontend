"use client";

import Image from "next/image";
import Link from "next/link";
import { useState } from "react";
import type { CatalogScene, SceneProgress } from "@/api/client";

type SaveControl = {
  saved: boolean;
  pending: boolean;
  disabled?: boolean;
  toggle: () => void;
};

export function SceneCard({ scene, progress, save, compact, eager }: {
  scene: CatalogScene;
  progress?: SceneProgress;
  save?: SaveControl;
  compact?: boolean;
  eager?: boolean;
}) {
  const [failedImage, setFailedImage] = useState<string | null>(null);
  const totalSeconds = Math.ceil(scene.durationMs / 1000);
  const minutes = Math.floor(totalSeconds / 60);
  const duration = minutes ? `${minutes}m ${totalSeconds % 60}s` : `${totalSeconds}s`;
  const image = scene.thumbnailUrl && scene.thumbnailUrl !== failedImage ? scene.thumbnailUrl : "/scene-fallback.svg";
  const percentage = progress?.totalExercises ? Math.min(100, Math.floor(100 * progress.correctExercises / progress.totalExercises)) : 0;

  return (
    <article className={`scene-card library-card${compact ? " library-card--continue" : ""}${save ? " library-card--save" : ""}`}>
      <Link className="library-card-link" href={`/lesson/${encodeURIComponent(scene.slug)}`}>
        <div className="scene-image">
          <Image src={image} alt="" fill unoptimized sizes={compact ? "120px" : "(max-width: 560px) 100vw, 300px"}
            loading={eager ? "eager" : "lazy"} referrerPolicy="no-referrer" onError={() => setFailedImage(scene.thumbnailUrl)} />
        </div>
        <div className="scene-copy">
          <h3>{scene.title}</h3>
          <p>{scene.language.name} · {scene.level} · {compact ? duration : scene.category.name}</p>
          {!compact && <p>{scene.dialogueCount} {scene.dialogueCount === 1 ? "dialogue" : "dialogues"} · {duration}</p>}
          {progress && <div className="scene-card-progress">
            <progress value={progress.correctExercises} max={progress.totalExercises || 1} aria-label="Dialogues correct" />
            <span>{compact ? `${percentage}% completed` : `${progress.correctExercises}/${progress.totalExercises} correct`}</span>
          </div>}
        </div>
      </Link>
      {save && (
        <button
          type="button"
          className="library-save"
          aria-label={`Favorite ${scene.title}`}
          aria-pressed={save.saved}
          title={save.saved ? "Remove from favorites" : "Save to favorites"}
          disabled={save.pending || save.disabled}
          onClick={save.toggle}
        >
          <span aria-hidden="true">{save.saved ? "♥" : "♡"}</span>
        </button>
      )}
    </article>
  );
}
