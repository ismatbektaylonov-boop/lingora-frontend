"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import type { CatalogScene, LingoraApi, Page } from "@/api/client";
import { FeedbackState } from "@/components/FeedbackState";
import { useLearnerSession } from "@/features/auth/LearnerSession";
import { RequireSession } from "@/features/auth/RequireSession";
import { SceneCard } from "./SceneCard";
import { useFavoriteActions } from "./useFavoriteActions";
import "./catalog.css";

export function FavoritesScreen() {
  const { api, session } = useLearnerSession();
  return (
    <RequireSession returnTo="/scenes/favorites">
      {session.state === "signedIn" && <SavedScenes key={session.learner.id} api={api} />}
    </RequireSession>
  );
}

function SavedScenes({ api }: { api: LingoraApi }) {
  const [page, setPage] = useState(1);
  const [reload, setReload] = useState(0);
  const [load, setLoad] = useState<{ key: string; result: Page<CatalogScene> | null }>();
  const heading = useRef<HTMLHeadingElement>(null);
  const { change, notice, pending } = useFavoriteActions(api);
  const key = `${page}:${reload}`;
  const result = load?.key === key ? load.result : undefined;

  useEffect(() => {
    const controller = new AbortController();
    void api.listFavorites(page, 12, controller.signal).then(
      (data) => {
        if (controller.signal.aborted) return;
        const finalPage = Math.max(1, data.pagination.totalPages);
        if (page > finalPage) setPage(finalPage);
        else setLoad({ key, result: data });
      },
      () => { if (!controller.signal.aborted) setLoad({ key, result: null }); },
    );
    return () => controller.abort();
  }, [api, key, page]);

  async function remove(scene: CatalogScene) {
    if (!(await change(scene, false))) return;
    heading.current?.focus();
    setReload((value) => value + 1);
  }

  function navigate(next: number) {
    heading.current?.focus();
    setPage(next);
  }

  return (
    <section className="catalog-library" aria-labelledby="saved-scenes-title">
      <div className="library-heading">
        <h1 id="saved-scenes-title" ref={heading} tabIndex={-1}>Favorites</h1>
        <Link className="button" href="/scenes">Explore scenes</Link>
      </div>
      {notice && <p className={notice.error ? "notice" : "sr-only"} role={notice.error ? "alert" : "status"}>{notice.text}</p>}
      {result === undefined && <FeedbackState kind="loading" title="Loading favorites…" />}
      {result === null && <FeedbackState kind="error" title="Couldn’t load favorites">
        <button type="button" className="button" onClick={() => setReload((value) => value + 1)}>Try again</button>
      </FeedbackState>}
      {result && (result.items.length ? <>
        <div className="scene-grid">{result.items.map((scene, index) => <SceneCard key={scene.id} scene={scene} eager={index === 0} save={{
          saved: true,
          pending: pending.has(scene.id),
          toggle: () => void remove(scene),
        }} />)}</div>
        {result.pagination.totalPages > 1 && <nav className="pagination" aria-label="Favorite pages">
          <button type="button" className="button" disabled={page <= 1} onClick={() => navigate(page - 1)}>Previous</button>
          <span>Page {page} of {result.pagination.totalPages}</span>
          <button type="button" className="button" disabled={page >= result.pagination.totalPages} onClick={() => navigate(page + 1)}>Next</button>
        </nav>}
      </> : <FeedbackState kind="empty" title="No favorites yet" description="Save a scene from the Scene Library to find it here.">
        <Link className="button primary" href="/scenes">Explore scenes</Link>
      </FeedbackState>)}
    </section>
  );
}
