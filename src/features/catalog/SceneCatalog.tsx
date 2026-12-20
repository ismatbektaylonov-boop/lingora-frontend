"use client";

import { FeedbackState } from "@/components/FeedbackState";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import type { CatalogCategory, CatalogFilters, CatalogLanguage, CatalogScene, LingoraApi, Page, SceneProgress } from "@/api/client";
import { useLearnerSession } from "@/features/auth/LearnerSession";
import { SceneCard } from "./SceneCard";
import { useFavoriteActions } from "./useFavoriteActions";
import "./catalog.css";

type Filters = Required<Pick<CatalogFilters, "language" | "category" | "level" | "sort">> & { search: string };
const defaults: Filters = { language: "", category: "", level: "", sort: "newest", search: "" };
const noHighlights = { continuing: [] as SceneProgress[], recent: [] as CatalogScene[] };

export function SceneCatalog() {
  const { api, session } = useLearnerSession();
  const learnerId = session.state === "signedIn" ? session.learner.id : undefined;
  return <SceneLibrary key={learnerId ?? session.state} api={api} learnerId={learnerId} checking={session.state === "checking"} />;
}

function SceneLibrary({ api, learnerId, checking }: { api: LingoraApi; learnerId?: string; checking: boolean }) {
  const { change, notice, pending } = useFavoriteActions(api);
  const [favoriteState, setFavoriteState] = useState<{ key: string; ids: Set<string> | null }>();
  const [favoriteOverrides, setFavoriteOverrides] = useState<ReadonlyMap<string, boolean>>(new Map());
  const [favoriteRetry, setFavoriteRetry] = useState(0);
  const [input, setInput] = useState("");
  const [filters, setFilters] = useState(defaults);
  const [page, setPage] = useState(1);
  const [retry, setRetry] = useState(0);
  const heading = useRef<HTMLHeadingElement>(null);
  const [references, setReferences] = useState<{ languages: CatalogLanguage[]; categories: CatalogCategory[] }>();
  const [referenceError, setReferenceError] = useState(false);
  const [features, setFeatures] = useState<{ key: string; shelves: typeof noHighlights }>();
  const [load, setLoad] = useState<{ key: string; result: Page<CatalogScene> | null }>();
  const [progress, setProgress] = useState<{ key: string; items: SceneProgress[] }>();
  const featured = !filters.search && !filters.language && !filters.category && !filters.level && filters.sort === "newest";
  const featureKey = `${learnerId ?? "guest"}:${retry}`;
  const shelves = featured ? (features?.key === featureKey ? features.shelves : null) : noHighlights;
  const excluded = shelves ? [...shelves.continuing.map((entry) => entry.scene.id), ...shelves.recent.map(({ id }) => id)].join(",") : null;
  const key = JSON.stringify([filters, page, excluded, retry]);
  const result = load?.key === key ? load.result : undefined;
  const sceneIds = [...(result?.items ?? []), ...(page === 1 ? shelves?.recent ?? [] : [])]
    .map(({ id }) => id).join(",");
  const visibleFavoriteIds = [...new Set([
    ...sceneIds.split(",").filter(Boolean),
    ...(page === 1 ? shelves?.continuing.map((entry) => entry.scene.id) ?? [] : []),
  ])].join(",");
  const favorites = favoriteState?.key === visibleFavoriteIds ? favoriteState.ids : undefined;
  const progressKey = `${learnerId ?? ""}:${sceneIds}`;
  const levels = references?.languages.find(({ code }) => code === filters.language)?.levels ?? [];

  useEffect(() => {
    const controller = new AbortController();
    void Promise.all([api.getCatalogLanguages(controller.signal), api.getCatalogCategories(controller.signal)])
      .then(([languages, categories]) => {
        if (!controller.signal.aborted) {
          setReferences({ languages, categories });
          setReferenceError(false);
        }
      }, () => { if (!controller.signal.aborted) setReferenceError(true); });
    return () => controller.abort();
  }, [api, retry]);

  useEffect(() => {
    if (!featured || checking) return;
    const controller = new AbortController();
    async function loadShelves() {
      const continuing = learnerId
        ? (await api.listProgress(1, 3, controller.signal, "in-progress").catch(() => null))?.items ?? []
        : [];
      const newest = await api.listScenes(1, "", controller.signal, {
        limit: 3, exclude: continuing.map((entry) => entry.scene.id),
      }).catch(() => null);
      if (!controller.signal.aborted) setFeatures({
        key: featureKey,
        shelves: { continuing, recent: newest?.items.slice(0, Math.max(0, newest.pagination.total - 1)) ?? [] },
      });
    }
    void loadShelves();
    return () => controller.abort();
  }, [api, checking, featureKey, featured, learnerId]);

  useEffect(() => {
    if (excluded === null) return;
    const controller = new AbortController();
    void api.listScenes(page, filters.search, controller.signal, {
      ...filters, exclude: excluded ? excluded.split(",") : [],
    }).then(
      (data) => { if (!controller.signal.aborted) setLoad({ key, result: data }); },
      () => { if (!controller.signal.aborted) setLoad({ key, result: null }); },
    );
    return () => controller.abort();
  }, [api, excluded, filters, key, page]);

  useEffect(() => {
    if (!learnerId || !sceneIds) return;
    const controller = new AbortController();
    void api.listProgress(1, 15, controller.signal, "all", sceneIds.split(",")).then(
      ({ items }) => { if (!controller.signal.aborted) setProgress({ key: progressKey, items }); },
      () => {},
    );
    return () => controller.abort();
  }, [api, learnerId, progressKey, sceneIds]);

  useEffect(() => {
    if (!learnerId || !visibleFavoriteIds) return;
    const controller = new AbortController();
    const ids = visibleFavoriteIds.split(",");
    void api.listFavorites(1, ids.length, controller.signal, ids).then(
      ({ items }) => {
        if (!controller.signal.aborted) setFavoriteState({ key: visibleFavoriteIds, ids: new Set(items.map(({ id }) => id)) });
      },
      () => { if (!controller.signal.aborted) setFavoriteState({ key: visibleFavoriteIds, ids: null }); },
    );
    return () => controller.abort();
  }, [api, favoriteRetry, learnerId, visibleFavoriteIds]);

  function saveFor(scene: CatalogScene) {
    if (!learnerId) return undefined;
    const override = favoriteOverrides.get(scene.id);
    const saved = override ?? favorites?.has(scene.id) ?? false;
    return {
      saved,
      pending: pending.has(scene.id),
      disabled: override === undefined && !favorites,
      toggle: async () => {
        if (await change(scene, !saved)) {
          setFavoriteOverrides((previous) => new Map(previous).set(scene.id, !saved));
        }
      },
    };
  }

  function update(changes: Partial<Filters>) {
    setFilters((current) => ({ ...current, ...changes }));
    setPage(1);
  }

  function changePage(nextPage: number) {
    setPage(nextPage);
    heading.current?.focus();
  }

  return (
    <div className="catalog-library">
      <header className="library-hero">
        <div className="library-heading">
          <h1>Explore scenes</h1>
          {learnerId && <Link className="button library-favorites-link" href="/scenes/favorites">Favorites</Link>}
        </div>
        <form className="search library-search" role="search" aria-label="Search published scenes" onSubmit={(event) => {
          event.preventDefault();
          update({ search: input.trim() });
        }}>
          <span className="library-search-icon" aria-hidden="true" />
          <input type="search" aria-label="Search scenes by title" placeholder="Search movies, cartoons and conversations…" maxLength={100}
            value={input} onChange={(event) => setInput(event.target.value)} />
          <button className="button">Search</button>
        </form>
      </header>
      <div className="library-filters">
        <div className="library-chips library-languages" role="group" aria-label="Language filters">
          {[["", "All languages"], ["en", "English"], ["ko", "Korean"]].map(([code, label]) => (
            <button type="button" className="library-chip" aria-pressed={filters.language === code} key={code}
              onClick={() => update({ language: code, level: "" })}>{label}</button>
          ))}
        </div>
        <div className="library-chips library-categories" role="group" aria-label="Category filters">
          {[{ slug: "", name: "All scenes" }, ...(references?.categories ?? [])].map(({ slug, name }) => (
            <button type="button" className="library-chip" aria-pressed={filters.category === slug} key={slug}
              onClick={() => update({ category: slug })}>{name}</button>
          ))}
        </div>
        <div className="library-sort">
        <label>Difficulty
          <select aria-label="Difficulty" disabled={!filters.language || !levels.length} value={filters.level} onChange={(event) => update({ level: event.target.value })}>
            <option value="">All levels</option>
            {levels.map(({ code, label }) => <option key={code} value={code}>{code} · {label}</option>)}
          </select>
        </label>
        <label>Sort by
          <select aria-label="Sort by" value={filters.sort} onChange={(event) => update({ sort: event.target.value === "popular" ? "popular" : "newest" })}>
            <option value="newest">Newest</option>
            <option value="popular">Popularity</option>
          </select>
        </label>
        </div>
      </div>
      {notice && <p className={notice.error ? "notice" : "sr-only"} role={notice.error ? "alert" : "status"}>{notice.text}</p>}
      {favorites === null && <p className="notice" role="status">Couldn’t load favorites. <button type="button" className="button" onClick={() => setFavoriteRetry((n) => n + 1)}>Retry favorites</button></p>}
      {referenceError && <p className="notice" role="status">Category and difficulty filters are unavailable. <button type="button" className="button" onClick={() => setRetry((n) => n + 1)}>Retry filters</button></p>}
      {page === 1 && !!shelves?.continuing.length && (
        <section aria-labelledby="continuing-scenes">
          <div className="catalog-heading">
            <h2 id="continuing-scenes">Continue learning</h2>
            {shelves.continuing.length === 1 && <p>{shelves.continuing[0].correctExercises} / {shelves.continuing[0].totalExercises}</p>}
          </div>
          <div className="library-continue">{shelves.continuing.map((entry, index) => <SceneCard key={entry.scene.id} scene={entry.scene} progress={entry} compact eager={index === 0} save={saveFor(entry.scene)} />)}</div>
        </section>
      )}
      <section aria-labelledby="discover-scenes">
        <div className="catalog-heading">
          <h2 id="discover-scenes" ref={heading} tabIndex={-1}>Discover scenes</h2>
          {result && <p role="status">{result.pagination.total} {result.pagination.total === 1 ? "scene" : "scenes"}</p>}
        </div>
        {result === undefined && <div className="scene-grid" role="status" aria-label="Loading scenes">
          {[0, 1, 2].map((index) => <div className="library-skeleton" key={index} aria-hidden="true"><div /><span /></div>)}
        </div>}
        {result === null && <FeedbackState kind="error" title="Couldn’t load scenes">
          <button className="button primary" onClick={() => setRetry((n) => n + 1)}>Try again</button>
        </FeedbackState>}
        {result && (result.items.length ? <>
          <div className="scene-grid">{result.items.map((scene, index) => <SceneCard key={scene.id} scene={scene} save={saveFor(scene)} eager={index === 0 && !(page === 1 && shelves?.continuing.length)}
            progress={learnerId && progress?.key === progressKey ? progress?.items.find((item) => item.scene.id === scene.id) : undefined} />)}</div>
          {result.pagination.totalPages > 1 && <nav className="pagination" aria-label="Scene pages">
            <button className="button" disabled={page <= 1} onClick={() => changePage(page - 1)}>Previous</button>
            <span>Page {page} of {result.pagination.totalPages}</span>
            <button className="button" disabled={page >= result.pagination.totalPages} onClick={() => changePage(page + 1)}>Next</button>
          </nav>}
        </> : <FeedbackState kind="empty" title={featured ? "No additional scenes yet" : "No matching scenes"}>
          {!featured && <button className="button" onClick={() => { setFilters(defaults); setInput(""); setPage(1); }}>Clear filters</button>}
        </FeedbackState>)}
      </section>
      {page === 1 && !!shelves?.recent.length && (
        <section aria-labelledby="recent-scenes">
          <h2 id="recent-scenes">Recently added</h2>
          <div className="scene-grid">{shelves.recent.map((scene) => <SceneCard key={scene.id} scene={scene} save={saveFor(scene)} progress={progress?.key === progressKey ? progress?.items.find((item) => item.scene.id === scene.id) : undefined} />)}</div>
        </section>
      )}
    </div>
  );
}
