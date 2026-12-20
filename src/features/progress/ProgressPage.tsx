"use client";

import { FeedbackState } from "@/components/FeedbackState";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useLearnerSession } from "@/features/auth/LearnerSession";
import { RequireSession } from "@/features/auth/RequireSession";
import { ApiError, type LingoraApi, type ProgressStatus } from "@/api/client";
import "./progress.css";

type ProgressResponse = Awaited<ReturnType<LingoraApi["listProgress"]>>;
type LoadResult =
  | { status: "error"; message: string }
  | { status: "ready"; data: ProgressResponse };

const PAGE_SIZE = 12;

export function ProgressScreen() {
  const { api } = useLearnerSession();
  return (
    <RequireSession returnTo="/progress">
      <ProgressPage api={api} />
    </RequireSession>
  );
}

function ProgressPage({ api }: { api: LingoraApi }) {
  const [page, setPage] = useState(1);
  const [status, setStatus] = useState<ProgressStatus>("all");
  const heading = useRef<HTMLHeadingElement>(null);
  const [retry, setRetry] = useState(0);
  const [load, setLoad] = useState<{
    api: LingoraApi;
    key: string;
    result: LoadResult;
  }>();
  const key = `${page}:${retry}:${status}`;
  const state =
    load?.api === api && load.key === key
      ? load.result
      : { status: "loading" as const };

  useEffect(() => {
    const controller = new AbortController();
    void api.listProgress(page, PAGE_SIZE, controller.signal, status).then(
      (data) => {
        if (!controller.signal.aborted)
          setLoad({ api, key, result: { status: "ready", data } });
      },
      (error: unknown) => {
        if (controller.signal.aborted) return;
        setLoad({
          api,
          key,
          result: {
            status: "error",
            message:
              error instanceof ApiError && error.message
                ? error.message
                : "We could not load your progress. Please try again.",
          },
        });
      },
    );
    return () => controller.abort();
  }, [api, key, page, status]);

  function changePage(nextPage: number) {
    heading.current?.focus();
    setPage(nextPage);
  }

  return (
    <div className="progress-page">
      <header className="progress-heading">
        <p className="progress-eyebrow">Your learning</p>
        <h1 ref={heading} tabIndex={-1}>My progress</h1>
        <p>Pick up where you left off and see how far you’ve come.</p>
      </header>

      <label className="progress-filter">
        Lesson status
        <select value={status} onChange={(event) => {
          const value = event.target.value;
          setStatus(value === "completed" || value === "in-progress" ? value : "all");
          setPage(1);
        }}>
          <option value="all">All lessons</option>
          <option value="in-progress">In progress</option>
          <option value="completed">Completed</option>
        </select>
      </label>
      <p className="sr-only" role="status">
        {state.status === "ready" && state.data.items.length > 0 &&
          `Lesson progress, page ${state.data.pagination.page} of ${state.data.pagination.totalPages}.`}
      </p>
      {state.status === "loading" && (
        <FeedbackState kind="loading" title="Loading your progress…" />
      )}
      {state.status === "error" && (
        <FeedbackState kind="error" title="Couldn’t load your progress" description={state.message}>
          <button
            className="button primary"
            type="button"
            onClick={() => setRetry((value) => value + 1)}
          >
            Try again
          </button>
        </FeedbackState>
      )}
      {state.status === "ready" && (
        <>
          {state.data.items.length === 0 ? (
            <FeedbackState
              kind="empty"
              title={page === 1 ? status === "all" ? "Your practice starts here" : "No lessons match this status" : "No lessons on this page"}
              description={
                page === 1
                  ? status === "all" ? "Submit an answer to see your progress here." : "Change the filter to see other lessons."
                  : "Go back to see your earlier lessons."
              }
            >
              {page === 1 ? (
                <Link className="button primary" href="/scenes">
                  Explore lessons
                </Link>
              ) : (
                <button
                  className="button"
                  type="button"
                  onClick={() => changePage(Math.max(1, page - 1))}
                >
                  Previous page
                </button>
              )}
            </FeedbackState>
          ) : (
            <>
              <div className="progress-list-heading">
                <h2>Your lessons</h2>
                <span>
                  {state.data.pagination.total}{" "}
                  {state.data.pagination.total === 1 ? "lesson" : "lessons"}
                </span>
              </div>
              <ul className="progress-list">
                {state.data.items.map((item) => {
                  const percent =
                    item.totalExercises > 0
                      ? Math.min(
                          100,
                          Math.max(
                            0,
                            (item.correctExercises / item.totalExercises) * 100,
                          ),
                        )
                      : 0;
                  return (
                    <li className="panel progress-card" key={item.scene.id}>
                      <div className="progress-card-top">
                        <div>
                          <p className="progress-meta">
                            {item.scene.language.name}{" "}
                            <span aria-hidden="true">·</span> {item.scene.level}{" "}
                            <span aria-hidden="true">·</span>{" "}
                            {item.scene.category.name}
                          </p>
                          <h3>
                            <Link
                              href={`/lesson/${encodeURIComponent(item.scene.slug)}`}
                            >
                              {item.scene.title}
                            </Link>
                          </h3>
                        </div>
                        <span
                          className={
                            item.completed
                              ? "progress-badge progress-badge-complete"
                              : "progress-badge"
                          }
                        >
                          {item.completed ? "Completed" : "In progress"}
                        </span>
                      </div>
                      <div className="progress-bar-label">
                        <span>Exercises correct</span>
                        <strong>
                          {item.correctExercises} / {item.totalExercises} · {Math.floor(percent)}%
                        </strong>
                      </div>
                      <div
                        className="progress-track"
                        role="progressbar"
                        aria-label={`${item.scene.title} exercises correct`}
                        aria-valuemin={0}
                        aria-valuemax={item.totalExercises || 1}
                        aria-valuenow={item.correctExercises}
                        aria-valuetext={`${item.correctExercises} of ${item.totalExercises} exercises correct`}
                      >
                        <span style={{ width: `${percent}%` }} />
                      </div>
                      <div className="progress-card-bottom">
                        <p>
                          {item.attemptedExercises}{" "}
                          {item.attemptedExercises === 1
                            ? "exercise"
                            : "exercises"}{" "}
                          attempted <span aria-hidden="true">·</span>{" "}
                          {item.attemptCount}{" "}
                          {item.attemptCount === 1 ? "attempt" : "attempts"} · {Math.max(0, item.totalExercises - item.correctExercises)} remaining
                        </p>
                        <Link
                          className="progress-open"
                          href={`/lesson/${encodeURIComponent(item.scene.slug)}`}
                        >
                          {item.completed ? "Review lesson" : "Continue lesson"}
                          <span className="sr-only">{`: ${item.scene.title}`}</span>{" "}
                          <span aria-hidden="true">→</span>
                        </Link>
                      </div>
                      {item.lastAttemptAt && (
                        <p className="progress-date">
                          Last practiced{" "}
                          {new Date(item.lastAttemptAt).toLocaleDateString(
                            undefined,
                            { year: "numeric", month: "short", day: "numeric" },
                          )}
                        </p>
                      )}
                    </li>
                  );
                })}
              </ul>
            </>
          )}
          {state.data.pagination.totalPages > 1 &&
            state.data.items.length > 0 && (
              <nav className="progress-pagination" aria-label="Progress pages">
                <button
                  className="button"
                  type="button"
                  disabled={page <= 1}
                  onClick={() => changePage(Math.max(1, page - 1))}
                >
                  Previous
                </button>
                <span>
                  Page {page} of {state.data.pagination.totalPages}
                </span>
                <button
                  className="button"
                  type="button"
                  disabled={page >= state.data.pagination.totalPages}
                  onClick={() =>
                    changePage(Math.min(state.data.pagination.totalPages, page + 1))
                  }
                >
                  Next
                </button>
              </nav>
            )}
        </>
      )}
    </div>
  );
}
