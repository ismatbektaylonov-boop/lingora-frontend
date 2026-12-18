"use client";

import { FieldErrorsProvider, TextAreaField, useFormValidation } from "@/components/form-validation";
import { useLearnerSession } from "@/features/auth/LearnerSession";
import { RequireSession } from "@/features/auth/RequireSession";
import { YouTubePlayer } from "@/features/video/YouTubePlayer";
import { formatVideoTime } from "@/features/video/youtube";
import { FeedbackState } from "@/components/FeedbackState";
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type FormEvent,
} from "react";
import Link from "next/link";
import { ApiError, type LingoraApi } from "@/api/client";
import "./lesson.css";

type Lesson = Awaited<ReturnType<LingoraApi["getLesson"]>>;
type Progress = Awaited<ReturnType<LingoraApi["getSceneProgress"]>>;
type Exercise = Lesson["exercises"][number];

type Feedback = {
  kind: "correct" | "incorrect" | "stale" | "error";
  text: string;
};

interface LessonProps {
  api: LingoraApi;
  slug: string;
}

export function LessonScreen({ slug }: { slug: string }) {
  const { api } = useLearnerSession();
  return (
    <RequireSession returnTo={`/lesson/${encodeURIComponent(slug)}`}>
      <LessonPage key={slug} api={api} slug={slug} />
    </RequireSession>
  );
}

function LessonPage({ api, slug }: LessonProps) {
  const [reload, setReload] = useState(0);
  return (
    <LessonContent
      key={`${slug}:${reload}`}
      api={api}
      slug={slug}
      onReload={() => setReload((value) => value + 1)}
    />
  );
}

function LessonContent({
  api,
  slug,
  onReload,
}: LessonProps & { onReload: () => void }) {
  const [lesson, setLesson] = useState<Lesson | null>(null);
  const [progress, setProgress] = useState<Progress | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [answer, setAnswer] = useState("");
  const [feedback, setFeedback] = useState<Feedback | null>(null);
  const [showHint, setShowHint] = useState(false);
  const [showTranslations, setShowTranslations] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<"missing" | "session" | "request">("request");
  const [submitting, setSubmitting] = useState(false);
  const { errors, validate, showFieldErrors, clearField, clear } = useFormValidation(submitting);
  const generation = useRef(0);
  const progressRequest = useRef(0);
  const listeningExercise = useRef<HTMLElement>(null);
  const selectedIndex = lesson?.exercises.findIndex(
    (exercise) => exercise.dialogueId === selectedId,
  ) ?? -1;
  const selected = lesson?.exercises[selectedIndex];
  const nextExercise = selected ? lesson?.exercises[selectedIndex + 1] : undefined;

  const loadProgress = useCallback(
    async (signal?: AbortSignal) => {
      const current = generation.current;
      const request = ++progressRequest.current;
      try {
        const result = await api.getSceneProgress(slug, signal);
        if (
          generation.current === current &&
          progressRequest.current === request &&
          !signal?.aborted
        )
          setProgress(result);
      } catch {
        if (
          generation.current === current &&
          progressRequest.current === request &&
          !signal?.aborted
        )
          setProgress(null);
      }
    },
    [api, slug],
  );

  useEffect(() => {
    const controller = new AbortController();
    const current = ++generation.current;
    void api
      .getLesson(slug, controller.signal)
      .then((data) => {
        if (generation.current !== current || controller.signal.aborted) return;
        setLesson(data);
        setSelectedId(data.exercises[0]?.dialogueId ?? null);
        void loadProgress(controller.signal);
      })
      .catch((error: unknown) => {
        if (generation.current !== current || controller.signal.aborted) return;
        setLoadError(
          error instanceof ApiError && error.status === 404
            ? "missing"
            : error instanceof ApiError && error.status === 401
              ? "session"
              : "request",
        );
      })
      .finally(() => {
        if (generation.current === current && !controller.signal.aborted)
          setLoading(false);
      });
    return () => {
      controller.abort();
      generation.current += 1;
    };
  }, [api, slug, loadProgress]);

  function chooseExercise(exercise: Exercise) {
    setSelectedId(exercise.dialogueId);
    clear();
    setAnswer("");
    setFeedback(null);
    setShowHint(false);
    setShowTranslations(false);
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!lesson || !selected || submitting || feedback?.kind === "stale") return;
    const form = event.currentTarget;
    if (!validate(form)) return;
    const current = generation.current;
    const dialogueId = selected.dialogueId;
    setSubmitting(true);
    setFeedback(null);
    try {
      const result = await api.submitAnswer(slug, {
        dialogueId,
        lessonVersion: lesson.lessonVersion,
        answer,
      });
      if (generation.current !== current) return;
      setFeedback({
        kind: result.correct ? "correct" : "incorrect",
        text: result.correct
          ? "That’s right. Nicely done!"
          : "Not quite. Listen again and try another answer.",
      });
      void loadProgress();
    } catch (error: unknown) {
      if (generation.current !== current) return;
      if (error instanceof ApiError && error.status === 409) {
        setFeedback({
          kind: "stale",
          text: "This lesson has changed since you opened it. Reload it to review the current exercises before answering.",
        });
      } else if (error instanceof ApiError && error.status === 404) {
        setFeedback({
          kind: "stale",
          text: "This exercise or lesson is no longer available. Reload to check for updates.",
        });
      } else if (error instanceof ApiError && error.status === 401) {
        setFeedback({
          kind: "error",
          text: "Your session has expired. Please sign in again.",
        });
      } else if (error instanceof ApiError && error.status === 400) {
        showFieldErrors(form, [{
          name: "answer",
          message: "Check that your answer is not blank and is no longer than 4,000 characters.",
        }]);
      } else {
        setFeedback({
          kind: "error",
          text: "We couldn’t confirm whether your answer was saved. Check your progress before choosing to submit again.",
        });
      }
    } finally {
      if (generation.current === current) setSubmitting(false);
    }
  }

  if (loading) return <FeedbackState kind="loading" title="Loading your lesson…" />;
  if (!lesson) {
    const missing = loadError === "missing";
    return (
      <FeedbackState
        kind={missing ? "empty" : "error"}
        heading="h1"
        title={missing ? "This lesson is no longer available" : "Couldn’t load this lesson"}
        description={
          missing ? "Browse the scene library to find another lesson." :
            loadError === "session" ? "Your session has expired. Sign in again to continue." :
              "Check your connection and try loading the lesson again."
        }
      >
        <button className="button primary" onClick={onReload}>Try again</button>
        <Link className="button" href="/scenes">Back to scenes</Link>
      </FeedbackState>
    );
  }

  const video = lesson.scene.video;
  const blocked = feedback?.kind === "stale";

  return (
    <div className="lesson-shell">
      <Link className="lesson-back" href="/scenes">
        ← All scenes
      </Link>
      <header className="lesson-heading">
        <div>
          <p className="lesson-eyebrow">
            Listening practice · {lesson.scene.language.name} ·{" "}
            {lesson.scene.level}
          </p>
          <h1>{lesson.scene.title}</h1>
          {lesson.scene.description && (
            <p className="lesson-description">{lesson.scene.description}</p>
          )}
        </div>
        {progress && (
          <div className="lesson-progress">
            <span>Your progress</span>
            <strong>
              {progress.correctExercises}{" "}
              <small>/ {progress.totalExercises} correct</small>
            </strong>
            <progress
              value={progress.correctExercises}
              max={Math.max(progress.totalExercises, 1)}
              aria-label="Exercises answered correctly"
            />
            {progress.completed && (
              <span className="lesson-complete">Lesson complete</span>
            )}
          </div>
        )}
      </header>
      <div className="lesson-layout">
        <aside className="lesson-sidebar panel" aria-labelledby="lesson-exercises-title">
          <p className="lesson-eyebrow">Practice at your pace</p>
          <h2 id="lesson-exercises-title">Exercises</h2>
          <p>Choose a clip to listen and respond.</p>
          <p className="sr-only" role="status">
            {selected && `Exercise ${selected.order} selected`}
          </p>
          <ol>
            {lesson.exercises.map((exercise) => (
              <li key={exercise.dialogueId}>
                <button
                  type="button"
                  disabled={submitting || blocked}
                  className={
                    exercise.dialogueId === selectedId ? "is-selected" : ""
                  }
                  aria-current={
                    exercise.dialogueId === selectedId ? "step" : undefined
                  }
                  onClick={() => chooseExercise(exercise)}
                >
                  <span className="lesson-number">{exercise.order}</span>
                  <span>
                    <strong>Exercise {exercise.order}</strong>
                    <small>
                      {formatVideoTime(exercise.startMs)}–
                      {formatVideoTime(exercise.endMs)}
                      {exercise.speaker ? ` · ${exercise.speaker}` : ""}
                    </small>
                  </span>
                  <span aria-hidden="true">→</span>
                </button>
              </li>
            ))}
          </ol>
        </aside>
        <section
          ref={listeningExercise}
          className="lesson-main"
          aria-label="Listening exercise"
          tabIndex={-1}
        >
          <YouTubePlayer
            key={selected?.dialogueId ?? video.videoId}
            videoId={video.videoId}
            title={`Video for ${lesson.scene.title}`}
            segment={selected ?? video}
          />
          {lesson.scene.sourceAttribution && (
            <p className="lesson-attribution">
              {lesson.scene.sourceAttribution}
            </p>
          )}
          {selected ? (
            <div className="lesson-work panel">
              <div className="lesson-work-header">
                <div>
                  <p className="lesson-eyebrow">Exercise {selected.order}</p>
                  <h2>What did you hear?</h2>
                </div>
                <span className="lesson-time">
                  {formatVideoTime(selected.startMs)}–{formatVideoTime(selected.endMs)}
                </span>
              </div>
              {selected.speaker && (
                <p className="lesson-speaker">Speaker: {selected.speaker}</p>
              )}
              <p className="lesson-instruction">
                Listen to the clip, then type what you hear.
              </p>
              <form method="post" noValidate aria-busy={submitting} onSubmit={submit} onInput={(event) => clearField(event.target)}>
                <FieldErrorsProvider errors={errors}>
                  <TextAreaField
                    label="Your answer"
                    id="lesson-answer"
                    name="answer"
                    value={answer}
                    onChange={(event) => setAnswer(event.target.value)}
                    required
                    maxLength={4000}
                    rows={3}
                    placeholder="Write what you hear…"
                    aria-describedby="lesson-answer-limit"
                    disabled={submitting || blocked}
                  />
                </FieldErrorsProvider>
                <div className="lesson-actions">
                  <button
                    className="button primary"
                    disabled={submitting || blocked}
                  >
                    {submitting ? "Checking…" : "Check answer"}
                  </button>
                  <span id="lesson-answer-limit">{answer.length} / 4000</span>
                </div>
              </form>
              {feedback && (
                <div
                  className={`lesson-feedback lesson-feedback--${feedback.kind}`}
                >
                  <p role={feedback.kind === "error" || blocked ? "alert" : "status"}>{feedback.text}</p>
                  {feedback.kind === "correct" && nextExercise && (
                    <button
                      type="button"
                      className="button primary"
                      onClick={() => {
                        chooseExercise(nextExercise);
                        listeningExercise.current?.focus();
                      }}
                    >
                      Next dialogue
                    </button>
                  )}
                  {blocked && (
                    <button className="button" onClick={onReload}>
                      Reload lesson
                    </button>
                  )}
                  {feedback.kind === "error" && (
                    <button
                      className="lesson-text-button"
                      onClick={() => void loadProgress()}
                    >
                      Refresh progress
                    </button>
                  )}
                </div>
              )}
              {(selected.hint || selected.translations.length > 0) && (
                <div className="lesson-help">
                  {selected.hint && (
                    <div>
                      <button
                        className="lesson-text-button"
                        onClick={() => setShowHint(!showHint)}
                        aria-expanded={showHint}
                        aria-controls="lesson-hint"
                      >
                        {showHint ? "Hide hint" : "Show hint"}
                      </button>
                      <p id="lesson-hint" hidden={!showHint}>{selected.hint}</p>
                    </div>
                  )}
                  {selected.translations.length > 0 && (
                    <div>
                      <button
                        className="lesson-text-button"
                        onClick={() => setShowTranslations(!showTranslations)}
                        aria-expanded={showTranslations}
                        aria-controls="lesson-translations"
                      >
                        {showTranslations
                          ? "Hide translations"
                          : "Show translations"}
                      </button>
                      <ul id="lesson-translations" hidden={!showTranslations}>
                        {selected.translations.map((translation) => (
                          <li key={translation.languageCode}>
                            <strong>{translation.languageCode.toUpperCase()}</strong>{" "}
                            <span lang={translation.languageCode}>{translation.text}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>
              )}
            </div>
          ) : (
            <FeedbackState
              kind="empty"
              title="No exercises yet"
              description="Choose another scene to practice listening and writing."
            >
              <Link className="button" href="/scenes">Browse scenes</Link>
            </FeedbackState>
          )}
        </section>
      </div>
    </div>
  );
}
