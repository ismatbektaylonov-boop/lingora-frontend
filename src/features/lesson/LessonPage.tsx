import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type FormEvent,
} from "react";
import { Link } from "react-router-dom";
import { ApiError, type LingoraApi } from "../../api/client";
import "./lesson.css";

type Lesson = Awaited<ReturnType<LingoraApi["getLesson"]>>;
type Progress = Awaited<ReturnType<LingoraApi["getSceneProgress"]>>;
type Exercise = Lesson["exercises"][number];

type Feedback = {
  kind: "correct" | "incorrect" | "stale" | "error";
  text: string;
};

export function LessonPage({ api, slug }: { api: LingoraApi; slug: string }) {
  const [lesson, setLesson] = useState<Lesson | null>(null);
  const [progress, setProgress] = useState<Progress | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [answer, setAnswer] = useState("");
  const [feedback, setFeedback] = useState<Feedback | null>(null);
  const [showHint, setShowHint] = useState(false);
  const [showTranslations, setShowTranslations] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [reload, setReload] = useState(0);
  const generation = useRef(0);
  const progressRequest = useRef(0);
  const selected = lesson?.exercises.find(
    (exercise) => exercise.dialogueId === selectedId,
  );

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
    setLoading(true);
    setLesson(null);
    setProgress(null);
    setSelectedId(null);
    setAnswer("");
    setFeedback(null);
    setLoadError("");
    setSubmitting(false);
    setShowHint(false);
    setShowTranslations(false);
    void api
      .getLesson(slug, controller.signal)
      .then((data) => {
        if (generation.current !== current || controller.signal.aborted) return;
        setLesson(data);
        setSelectedId(data.exercises[0]?.dialogueId ?? null);
      })
      .catch((error: unknown) => {
        if (generation.current !== current || controller.signal.aborted) return;
        setLoadError(
          error instanceof ApiError && error.status === 404
            ? "This lesson is no longer available."
            : error instanceof ApiError && error.status === 401
              ? "Your session has expired. Please sign in again."
              : "We couldn’t load this lesson. Please try again.",
        );
      })
      .finally(() => {
        if (generation.current === current && !controller.signal.aborted)
          setLoading(false);
      });
    void loadProgress(controller.signal);
    return () => {
      controller.abort();
      generation.current += 1;
    };
  }, [api, slug, reload, loadProgress]);

  function chooseExercise(exercise: Exercise) {
    setSelectedId(exercise.dialogueId);
    setAnswer("");
    setFeedback(null);
    setShowHint(false);
    setShowTranslations(false);
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!lesson || !selected || submitting || !answer.trim()) return;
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
        setFeedback({
          kind: "error",
          text: "Check that your answer is not blank and is no longer than 4,000 characters.",
        });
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

  if (loading)
    return (
      <div className="lesson-shell">
        <div className="lesson-state panel" role="status">
          Loading your lesson…
        </div>
      </div>
    );
  if (!lesson)
    return (
      <div className="lesson-shell">
        <div className="lesson-state panel">
          <p>{loadError}</p>
          <button
            className="button primary"
            onClick={() => setReload((n) => n + 1)}
          >
            Try again
          </button>{" "}
          <Link to="/">Back to scenes</Link>
        </div>
      </div>
    );

  const video = lesson.scene.video;
  const videoUrl = selected
    ? `https://www.youtube-nocookie.com/embed/${encodeURIComponent(video.videoId)}?start=${Math.floor(selected.startMs / 1000)}&end=${Math.ceil(selected.endMs / 1000)}&rel=0`
    : `https://www.youtube-nocookie.com/embed/${encodeURIComponent(video.videoId)}?start=${Math.floor(video.startMs / 1000)}&end=${Math.ceil(video.endMs / 1000)}&rel=0`;
  const blocked = feedback?.kind === "stale";

  return (
    <div className="lesson-shell">
      <Link className="lesson-back" to="/">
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
            {progress.completed && <span>Lesson complete</span>}
          </div>
        )}
      </header>
      <div className="lesson-layout">
        <section className="lesson-main" aria-label="Listening exercise">
          <div className="lesson-video panel">
            <iframe
              key={videoUrl}
              src={videoUrl}
              title={`Video for ${lesson.scene.title}`}
              allow="encrypted-media; picture-in-picture"
              allowFullScreen
              referrerPolicy="strict-origin-when-cross-origin"
            />
          </div>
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
                  {formatTime(selected.startMs)}–{formatTime(selected.endMs)}
                </span>
              </div>
              {selected.speaker && (
                <p className="lesson-speaker">Speaker: {selected.speaker}</p>
              )}
              <p className="lesson-instruction">
                Listen to the clip, then type what you hear.
              </p>
              <form onSubmit={submit}>
                <label htmlFor="lesson-answer">Your answer</label>
                <textarea
                  id="lesson-answer"
                  value={answer}
                  onChange={(event) => setAnswer(event.target.value)}
                  maxLength={4000}
                  rows={3}
                  placeholder="Write what you hear…"
                  disabled={submitting || blocked}
                />
                <div className="lesson-actions">
                  <button
                    className="button primary"
                    disabled={!answer.trim() || submitting || blocked}
                  >
                    {submitting ? "Checking…" : "Check answer"}
                  </button>
                  <span>{answer.length} / 4000</span>
                </div>
              </form>
              {feedback && (
                <div
                  className={`lesson-feedback lesson-feedback--${feedback.kind}`}
                  role="status"
                >
                  <p>{feedback.text}</p>
                  {blocked && (
                    <button
                      className="button"
                      onClick={() => setReload((n) => n + 1)}
                    >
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
                      >
                        {showHint ? "Hide hint" : "Show hint"}
                      </button>
                      {showHint && <p>{selected.hint}</p>}
                    </div>
                  )}
                  {selected.translations.length > 0 && (
                    <div>
                      <button
                        className="lesson-text-button"
                        onClick={() => setShowTranslations(!showTranslations)}
                        aria-expanded={showTranslations}
                      >
                        {showTranslations
                          ? "Hide translations"
                          : "Show translations"}
                      </button>
                      {showTranslations && (
                        <ul>
                          {selected.translations.map((translation) => (
                            <li key={translation.languageCode}>
                              <strong>
                                {translation.languageCode.toUpperCase()}
                              </strong>{" "}
                              {translation.text}
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>
          ) : (
            <div className="lesson-state panel">
              <h2>No exercises yet</h2>
              <p>There are no exercises available for this lesson.</p>
            </div>
          )}
        </section>
        <aside className="lesson-sidebar panel">
          <p className="lesson-eyebrow">Practice at your pace</p>
          <h2>Exercises</h2>
          <p>Choose a clip to listen and respond.</p>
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
                      {formatTime(exercise.startMs)}–
                      {formatTime(exercise.endMs)}
                      {exercise.speaker ? ` · ${exercise.speaker}` : ""}
                    </small>
                  </span>
                  <span aria-hidden="true">→</span>
                </button>
              </li>
            ))}
          </ol>
        </aside>
      </div>
    </div>
  );
}

function formatTime(ms: number) {
  const seconds = Math.floor(ms / 1000);
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}
