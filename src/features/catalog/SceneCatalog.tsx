"use client";

import { FeedbackState } from "@/components/FeedbackState";
import Image from "next/image";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import type { CatalogCategory, CatalogFilters, CatalogLanguage, CatalogScene, Page, SceneProgress } from "@/api/client";
import { useLearnerSession } from "@/features/auth/LearnerSession";
import "./catalog.css";

type Filters = Required<Pick<CatalogFilters, "language" | "category" | "level" | "sort">> & { search: string };
const defaults: Filters = { language: "", category: "", level: "", sort: "newest", search: "" };
const noHighlights = { continuing: [] as SceneProgress[], recent: [] as CatalogScene[] };

export function SceneCatalog() {
  const { api, session } = useLearnerSession();
  const learnerId = session.state === "signedIn" ? session.learner.id : undefined;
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
  const featureKey = `${learnerId ?? session.state}:${retry}`;
  const shelves = featured ? (features?.key === featureKey ? features.shelves : null) : noHighlights;
  const excluded = shelves ? [...shelves.continuing.map((entry) => entry.scene.id), ...shelves.recent.map(({ id }) => id)].join(",") : null;
  const key = JSON.stringify([filters, page, excluded, retry]);
  const result = load?.key === key ? load.result : undefined;
  const sceneIds = [...(result?.items ?? []), ...(page === 1 ? shelves?.recent ?? [] : [])]
    .map(({ id }) => id).join(",");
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
    if (!featured || session.state === "checking") return;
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
  }, [api, featureKey, featured, learnerId, session.state]);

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
        <h1>Scene library</h1>
        <p>Practice listening in English and Korean with video scenes.</p>
        <form className="search" role="search" aria-label="Search published scenes" onSubmit={(event) => {
          event.preventDefault();
          update({ search: input.trim() });
        }}>
          <input aria-label="Search scenes by title" placeholder="Search by title" maxLength={100}
            value={input} onChange={(event) => setInput(event.target.value)} />
          <button className="button primary">Search</button>
        </form>
      </header>
      <div className="library-filters">
        <label>Language
          <select aria-label="Language" value={filters.language} onChange={(event) => update({ language: event.target.value, level: "" })}>
            <option value="">All languages</option>
            <option value="en">English</option>
            <option value="ko">Korean</option>
          </select>
        </label>
        <label>Category
          <select aria-label="Category" value={filters.category} onChange={(event) => update({ category: event.target.value })}>
            <option value="">All categories</option>
            {references?.categories.map(({ slug, name }) => <option key={slug} value={slug}>{name}</option>)}
          </select>
        </label>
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
      {referenceError && <p className="notice" role="status">Category and difficulty filters are unavailable. <button type="button" className="button" onClick={() => setRetry((n) => n + 1)}>Retry filters</button></p>}
      {page === 1 && !!shelves?.continuing.length && (
        <section aria-labelledby="continuing-scenes">
          <h2 id="continuing-scenes">Continue learning</h2>
          <div className="scene-grid">{shelves.continuing.map((entry) => <SceneCard key={entry.scene.id} scene={entry.scene} progress={entry} />)}</div>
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
          <div className="scene-grid">{result.items.map((scene) => <SceneCard key={scene.id} scene={scene}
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
          <div className="scene-grid">{shelves.recent.map((scene) => <SceneCard key={scene.id} scene={scene} progress={progress?.key === progressKey ? progress?.items.find((item) => item.scene.id === scene.id) : undefined} />)}</div>
        </section>
      )}
    </div>
  );
}

function SceneCard({ scene, progress }: { scene: CatalogScene; progress?: SceneProgress }) {
  const [failedImage, setFailedImage] = useState<string | null>(null);
  const totalSeconds = Math.ceil(scene.durationMs / 1000);
  const duration = [Math.floor(totalSeconds / 60) && `${Math.floor(totalSeconds / 60)}m`, `${totalSeconds % 60}s`].filter(Boolean).join(" ");
  const image = scene.thumbnailUrl && scene.thumbnailUrl !== failedImage ? scene.thumbnailUrl : "/scene-fallback.svg";
  return (
    <Link className="scene-card panel" href={`/lesson/${encodeURIComponent(scene.slug)}`}>
      <div className="scene-image">
        <Image src={image} alt="" fill unoptimized sizes="(max-width: 600px) 100vw, 300px"
          referrerPolicy="no-referrer" onError={() => setFailedImage(scene.thumbnailUrl)} />
      </div>
      <div className="scene-copy">
        <p className="scene-meta">{scene.language.name} · {scene.level} · {scene.category.name}</p>
        <h3>{scene.title}</h3>
        <p>{scene.dialogueCount} {scene.dialogueCount === 1 ? "dialogue" : "dialogues"} · {duration}</p>
        {progress && <div className="scene-card-progress">
          <progress value={progress.correctExercises} max={progress.totalExercises || 1} aria-label="Dialogues correct" />
          <span>{progress.correctExercises}/{progress.totalExercises} correct</span>
        </div>}
      </div>
    </Link>
  );
}
