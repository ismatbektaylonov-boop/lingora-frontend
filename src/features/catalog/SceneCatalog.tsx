"use client";

import { FeedbackState } from "@/components/FeedbackState";
import Image from "next/image";
import Link from "next/link";
import { useEffect, useRef, useState, type FormEvent } from "react";
import type { CatalogScene, LingoraApi, Page } from "@/api/client";
import { useLearnerSession } from "@/features/auth/LearnerSession";

export function SceneCatalog() {
  const { api } = useLearnerSession();
  const [searchInput, setSearchInput] = useState("");
  const searchField = useRef<HTMLInputElement>(null);
  const catalogHeading = useRef<HTMLHeadingElement>(null);
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [retry, setRetry] = useState(0);
  const [load, setLoad] = useState<{
    api: LingoraApi;
    key: string;
    result: Page<CatalogScene> | null;
  }>();
  const key = JSON.stringify([page, search, retry]);
  const current = load?.api === api && load.key === key ? load : null;
  const result = current?.result;
  const state = current ? (result ? "ready" : "error") : "loading";

  useEffect(() => {
    const controller = new AbortController();
    void api
      .listScenes(page, search, controller.signal)
      .then((result) => {
        if (!controller.signal.aborted) setLoad({ api, key, result });
      })
      .catch(() => {
        if (!controller.signal.aborted) setLoad({ api, key, result: null });
      });
    return () => controller.abort();
  }, [api, key, page, search]);

  function changePage(nextPage: number) {
    catalogHeading.current?.focus();
    setPage(nextPage);
  }

  function applySearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPage(1);
    setSearch(searchInput.trim());
  }

  return (
    <>
      <section className="catalog-hero">
        <div className="hero-copy">
          <p className="eyebrow">Scene library</p>
          <h1>
            Listen in.
            <br />
            Write it down.
          </h1>
          <p>
            Practice English and Korean with short video scenes. Hear a line,
            then write what you heard.
          </p>
        </div>
        <div className="hero-decoration" aria-hidden="true">
          <div className="art-orbit orbit-one" />
          <div className="art-orbit orbit-two" />
          <div className="art-terminal">
            <div className="art-wave">
              {[20, 39, 66, 105, 74, 49, 82, 116, 65, 37, 21].map(
                (height, index) => (
                  <i key={index} style={{ height }} />
                ),
              )}
            </div>
            <div className="art-track">
              <i />
            </div>
          </div>
        </div>
      </section>
      <section className="catalog" aria-labelledby="catalog-title">
        <div className="catalog-heading">
          <div>
            <h2 id="catalog-title" ref={catalogHeading} tabIndex={-1}>Published scenes</h2>
            {state === "ready" && result && (
              <p>
                {result.pagination.total}{" "}
                {result.pagination.total === 1 ? "scene" : "scenes"}
              </p>
            )}
          </div>
          <form className="search" role="search" aria-label="Search published scenes" onSubmit={applySearch}>
            <input
              ref={searchField}
              aria-label="Search scenes by title"
              placeholder="Search by title"
              value={searchInput}
              onChange={(event) => setSearchInput(event.target.value)}
              maxLength={100}
            />
            <button className="button secondary">Search</button>
          </form>
        </div>
        <p className="sr-only" role="status">
          {result && result.items.length > 0 && `Scene results, page ${result.pagination.page} of ${result.pagination.totalPages}.`}
        </p>
        {state === "loading" && (
          <FeedbackState kind="loading" title="Loading scenes…" />
        )}
        {state === "error" && (
          <FeedbackState
            kind="error"
            heading="h3"
            title="Couldn’t load the scene library"
            description="Check your connection and try loading the scenes again."
          >
            <button
              className="button primary"
              onClick={() => setRetry(retry + 1)}
            >
              Try again
            </button>
          </FeedbackState>
        )}
        {state === "ready" &&
          result &&
          (result.items.length ? (
            <>
              <div className="scene-grid">
                {result.items.map((scene) => (
                  <SceneCard key={scene.id} scene={scene} />
                ))}
              </div>
              {result.pagination.totalPages > 1 && (
                <nav className="pagination" aria-label="Scene pages">
                  <button
                    className="button secondary"
                    disabled={page <= 1}
                    onClick={() => changePage(page - 1)}
                  >
                    Previous
                  </button>
                  <span>
                    Page {page} of {result.pagination.totalPages}
                  </span>
                  <button
                    className="button secondary"
                    disabled={page >= result.pagination.totalPages}
                    onClick={() => changePage(page + 1)}
                  >
                    Next
                  </button>
                </nav>
              )}
            </>
          ) : (
            <FeedbackState
              kind="empty"
              heading="h3"
              title={
                search ? "No scenes match that title" :
                  page > 1 ? "No scenes on this page" : "No published scenes yet"
              }
              description={
                search ? "Try a shorter title or clear the search to see all published scenes." :
                  page > 1 ? "Go back to the first page to browse available scenes." :
                    "Published listening lessons will appear here."
              }
            >
              {search ? (
                <button
                  className="button secondary"
                  onClick={() => {
                    setSearch("");
                    setSearchInput("");
                    setPage(1);
                    searchField.current?.focus();
                  }}
                >
                  Clear search
                </button>
              ) : (
                page > 1 && (
                  <button
                    className="button secondary"
                    onClick={() => changePage(1)}
                  >
                    Back to first page
                  </button>
                )
              )}
            </FeedbackState>
          ))}
      </section>
    </>
  );
}

function SceneCard({ scene }: { scene: CatalogScene }) {
  const [hasImage, setHasImage] = useState(true);
  return (
    <Link
      className="scene-card panel"
      href={`/lesson/${encodeURIComponent(scene.slug)}`}
    >
      <div className="scene-image">
        {hasImage && scene.thumbnailUrl && (
          <Image
            src={scene.thumbnailUrl}
            fill
            unoptimized
            loading="lazy"
            referrerPolicy="no-referrer"
            alt=""
            onError={() => setHasImage(false)}
          />
        )}
        <span className="play-mark" aria-hidden="true">
          ▶
        </span>
      </div>
      <div className="scene-copy">
        <p className="scene-meta">
          {scene.language.name} <span aria-hidden="true">·</span> {scene.level} <span aria-hidden="true">·</span>{" "}
          {scene.category.name}
        </p>
        <h3>{scene.title}</h3>
        <p>
          {scene.dialogueCount}{" "}
          {scene.dialogueCount === 1 ? "exercise" : "exercises"} <span aria-hidden="true">·</span>{" "}
          {Math.ceil(scene.durationMs / 1000)} sec
        </p>
      </div>
    </Link>
  );
}
