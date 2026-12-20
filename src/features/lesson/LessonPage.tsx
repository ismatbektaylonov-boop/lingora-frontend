"use client";

import { FieldErrorsProvider, InputField, useFormValidation } from "@/components/form-validation";
import { useLearnerSession } from "@/features/auth/LearnerSession";
import { RequireSession } from "@/features/auth/RequireSession";
import { YouTubePlayer, type YouTubeControls } from "@/features/video/YouTubePlayer";
import { AnswerTiles } from "./AnswerTiles";
import { FeedbackState } from "@/components/FeedbackState";
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent,
} from "react";
import Link from "next/link";
import { ApiError, type AnswerResult, type CharacterFeedback, type LingoraApi } from "@/api/client";
import { lessonPreferences, readLessonPreferences, saveLessonPreferences, type LessonPreferences } from "./preferences";
import "./lesson.css";

type Lesson = Awaited<ReturnType<LingoraApi["getLesson"]>>;
type Progress = Awaited<ReturnType<LingoraApi["getSceneProgress"]>>;
type Exercise = Lesson["exercises"][number];

type Feedback = {
  kind: "correct" | "incorrect" | "stale" | "error";
  text: string;
  characters?: AnswerResult["characterFeedback"];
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
  const [preferences, setPreferences] = useState(lessonPreferences);
  const [progressUnavailable, setProgressUnavailable] = useState(false);
  const [progress, setProgress] = useState<Progress | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [answer, setAnswer] = useState("");
  const [feedback, setFeedback] = useState<Feedback | null>(null);
  const [preview, setPreview] = useState<{ answer: string; dialogueId: string; feedback: CharacterFeedback }>();
  const [selection, setSelection] = useState({ start: 0, end: 0 });
  const [isComposing, setIsComposing] = useState(false);
  const [restartCount, setRestartCount] = useState(0);
  const [showHint, setShowHint] = useState(false);
  const [showTranslations, setShowTranslations] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<"missing" | "session" | "request">("request");
  const [submitting, setSubmitting] = useState(false);
  const { errors, validate, showFieldErrors, clearField, clear } = useFormValidation(submitting);
  const generation = useRef(0);
  const progressRequest = useRef(0);
  const player = useRef<YouTubeControls>(null);
  const navigator = useRef<HTMLDetailsElement>(null);
  const answerInput = useRef<HTMLInputElement>(null);
  const composing = useRef(false);
  const imeConfirmation = useRef(false);
  const advanceTimer = useRef<number | undefined>(undefined);
  const focusAfterAdvance = useRef(false);
  const [playbackNote, setPlaybackNote] = useState("");
  const selectedIndex = lesson?.exercises.findIndex(
    (exercise) => exercise.dialogueId === selectedId,
  ) ?? -1;
  const selected = lesson?.exercises[selectedIndex];
  const nextExercise = selected ? lesson?.exercises[selectedIndex + 1] : undefined;
  const previousExercise = selected ? lesson?.exercises[selectedIndex - 1] : undefined;
  const blocked = feedback?.kind === "stale";
  const checked = feedback?.kind === "correct";
  const lessonVersion = lesson?.lessonVersion;
  const completedIds = new Set(progress?.correctDialogueIds ?? []);
  const translations = selected?.translations.filter(({ languageCode }) =>
    languageCode.toLowerCase().split("-")[0] === preferences.translation) ?? [];
  const hasHint = preferences.mode !== "hard" && !!(selected?.hint || selected?.answerPattern?.length);

  useEffect(() => {
    // Load browser preferences after hydration.
    const task = window.setTimeout(() => setPreferences(readLessonPreferences()), 0);
    return () => window.clearTimeout(task);
  }, []);

  function updatePreferences(changes: Partial<LessonPreferences>) {
    const next = { ...preferences, ...changes };
    setPreferences(next);
    saveLessonPreferences(next);
  }

  useEffect(() => {
    if (preferences.mode !== "easy" || !selected || !lessonVersion || !answer.trim() || !selected.answerPattern ||
        isComposing || submitting || blocked || checked || feedback?.kind === "incorrect") return;
    const { dialogueId } = selected;
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      void api.previewAnswer(slug, { dialogueId, lessonVersion, answer }, controller.signal)
        .then((result) => {
          if (!controller.signal.aborted) setPreview({ answer, dialogueId, feedback: result });
        })
        .catch(() => {
          // A failed preview never prevents submitting through the answer endpoint.
        });
    }, 240);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [api, slug, selected, lessonVersion, answer, isComposing, submitting, blocked, checked, feedback?.kind, preferences.mode]);

  const loadProgress = useCallback(
    async (signal?: AbortSignal) => {
      const current = generation.current;
      const request = ++progressRequest.current;
      try {
        const result = await api.getSceneProgress(slug, signal);
        if (generation.current === current && progressRequest.current === request && !signal?.aborted) {
          setProgress(result);
          setProgressUnavailable(false);
          return result;
        }
      } catch {
        if (generation.current === current && progressRequest.current === request && !signal?.aborted) {
          setProgressUnavailable(true);
        }
      }
      return null;
    },
    [api, slug],
  );

  useEffect(() => {
    const controller = new AbortController();
    const current = ++generation.current;
    void api
      .getLesson(slug, controller.signal)
      .then(async (data) => {
        const saved = await loadProgress(controller.signal);
        if (generation.current !== current || controller.signal.aborted) return;
        setLesson(data);
        const complete = new Set(saved?.correctDialogueIds ?? []);
        const resume = data.exercises.find(({ dialogueId }) => !complete.has(dialogueId));
        setSelectedId((resume ?? data.exercises[0])?.dialogueId ?? null);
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
      window.clearTimeout(advanceTimer.current);
      generation.current += 1;
    };
  }, [api, slug, loadProgress]);

  useEffect(() => {
    if (!focusAfterAdvance.current) return;
    focusAfterAdvance.current = false;
    answerInput.current?.focus({ preventScroll: true });
  }, [selectedId]);

  function chooseExercise(exercise: Exercise, focusAnswer = false) {
    window.clearTimeout(advanceTimer.current);
    focusAfterAdvance.current = focusAnswer && exercise.dialogueId !== selectedId;
    if (focusAnswer && exercise.dialogueId === selectedId) answerInput.current?.focus({ preventScroll: true });
    if (navigator.current) navigator.current.open = false;
    composing.current = false;
    setIsComposing(false);
    setPreview(undefined);
    setSelection({ start: 0, end: 0 });
    setPlaybackNote("");
    setSelectedId(exercise.dialogueId);
    clear();
    setAnswer("");
    setFeedback(null);
    setShowHint(false);
    setShowTranslations(false);
  }

  function updateSelection(input: HTMLInputElement) {
    setSelection({ start: input.selectionStart ?? 0, end: input.selectionEnd ?? 0 });
  }

  function restart() {
    const first = lesson?.exercises[0];
    if (!first || submitting || blocked) return;
    chooseExercise(first);
    setRestartCount((value) => value + 1);
  }

  function replay() {
    if (!player.current?.play(selected ?? lesson?.scene.video)) {
      setPlaybackNote("Playback is unavailable. Check the player above.");
    } else {
      setPlaybackNote("");
    }
  }

  function handleShortcut(event: KeyboardEvent<HTMLElement>) {
    if (!event.altKey || event.ctrlKey || event.metaKey || event.shiftKey ||
        event.repeat || event.nativeEvent.isComposing || composing.current) return;

    if (event.code === "KeyR") replay();
    else if (event.code === "KeyH" && hasHint) setShowHint((value) => !value);
    else if (event.code === "KeyT" && translations.length) setShowTranslations((value) => !value);
    else if (event.code === "KeyP" && previousExercise && !submitting && !blocked) chooseExercise(previousExercise, true);
    else if (event.code === "KeyN" && nextExercise && !submitting && !blocked) chooseExercise(nextExercise, true);
    else if (event.code === "KeyS") restart();
    else return;
    event.preventDefault();
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!lesson || !selected || submitting || composing.current || imeConfirmation.current ||
        feedback?.kind === "stale" || feedback?.kind === "correct") return;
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
        characterFeedback: preferences.mode !== "hard",
      });
      if (generation.current !== current) return;
      setFeedback({
        kind: result.correct ? "correct" : "incorrect",
        characters: result.characterFeedback,
        text: result.correct
          ? "That’s right. Nicely done!"
          : "Not quite. Listen again and try another answer.",
      });
      void loadProgress();
      const nextUnanswered = [...lesson.exercises.slice(selectedIndex + 1), ...lesson.exercises.slice(0, selectedIndex)]
        .find(({ dialogueId: id }) => !completedIds.has(id));
      if (result.correct && nextUnanswered) {
        advanceTimer.current = window.setTimeout(() => {
          // Keep keyboard users in the exercise without stealing focus elsewhere.
          const active = document.activeElement;
          const keepFocus = active === document.body ||
            !!active?.closest(".lesson-next, .lesson-form");
          chooseExercise(nextUnanswered, keepFocus);
        }, 1000);
      }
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
  const total = lesson.exercises.length;
  const completed = progress?.correctExercises ?? 0;
  const liveFeedback = preferences.mode === "easy" && !isComposing && preview?.answer === answer && preview?.dialogueId === selectedId
    ? preview?.feedback
    : undefined;
  const characters = preferences.mode === "hard" ? undefined : feedback?.characters ?? liveFeedback;

  return (
    <article className="lesson-shell" onKeyDown={handleShortcut}>
      <header className="lesson-nav">
        <Link className="lesson-back" href="/scenes" aria-label="Back to scenes">
          <span aria-hidden="true">←</span><span>Scenes</span>
        </Link>
        <h1 title={lesson.scene.title}>{lesson.scene.title}</h1>
        <span className="lesson-level">{lesson.scene.language.name} · {lesson.scene.level}</span>
      </header>
      {total > 0 && (
        <div className="lesson-progress">
          <progress value={completed} max={total} aria-label="Dialogues answered correctly" />
          <details className="lesson-dialogue-picker" ref={navigator}>
            <summary>Dialogue {selectedIndex + 1} / {total}</summary>
            <nav className="lesson-dialogue-grid" aria-label="Choose a dialogue">
              {lesson.exercises.map((exercise, index) => {
                const done = completedIds.has(exercise.dialogueId);
                return <button className={`button${done ? " secondary" : ""}`} key={exercise.dialogueId}
                  aria-current={exercise.dialogueId === selectedId ? "step" : undefined}
                  aria-label={`Dialogue ${index + 1}, ${done ? "completed" : "unanswered"}`}
                  disabled={submitting || blocked} type="button" onClick={() => chooseExercise(exercise, true)}>
                  {index + 1}{done && <span aria-hidden="true"> ✓</span>}
                </button>;
              })}
            </nav>
          </details>
        </div>
      )}
      {!!total && <p className="lesson-progress-note" role="status">
        {progressUnavailable ? "Saved progress temporarily unavailable" :
          `${completed} completed · ${Math.max(0, total - completed)} unanswered · ${Math.floor(100 * completed / total)}%`}
      </p>}
      <p className="sr-only" role="status">
        {selected && `Dialogue ${selectedIndex + 1} of ${total}`}
      </p>
      <YouTubePlayer
        key={video.videoId}
        selectionKey={`${selected?.dialogueId ?? video.videoId}:${restartCount}`}
        ref={player}
        videoId={video.videoId}
        title={`Video for ${lesson.scene.title}`}
        segment={selected ?? video}
        playbackRate={preferences.speed}
        autoReplay={preferences.loop && !checked && !blocked}
        showPlaybackButton={!selected}
      />
      {selected ? (
        <section className="lesson-work" aria-labelledby="lesson-instruction">
          <h2 id="lesson-instruction">Listen and write</h2>
          <form
            className="lesson-form"
            method="post"
            noValidate
            aria-busy={submitting}
            onSubmit={submit}
            onInput={(event) => clearField(event.target)}
          >
            <div className="lesson-entry">
              <div className="lesson-answer-surface">
                <AnswerTiles
                  answer={answer}
                  pattern={preferences.mode === "hard" ? undefined : selected.answerPattern}
                  feedback={characters}
                  correct={checked}
                  reveal={preferences.mode === "easy" || showHint}
                  selection={selection}
                />
                <FieldErrorsProvider errors={errors}>
                  <InputField
                    ref={answerInput}
                    label="Your answer"
                    id="lesson-answer"
                    name="answer"
                    value={answer}
                    onChange={(event) => {
                      setAnswer(event.target.value);
                      updateSelection(event.currentTarget);
                      if (feedback?.kind === "incorrect") setFeedback(null);
                    }}
                    onSelect={(event) => updateSelection(event.currentTarget)}
                    onCompositionStart={() => {
                      composing.current = true;
                      setIsComposing(true);
                    }}
                    onCompositionEnd={() => {
                      composing.current = false;
                      setIsComposing(false);
                    }}
                    onKeyDown={(event) => {
                      if (event.key === "Enter" &&
                          (composing.current || event.nativeEvent.isComposing || event.keyCode === 229)) {
                        // Let the IME commit the candidate while suppressing form submission.
                        imeConfirmation.current = true;
                        window.setTimeout(() => { imeConfirmation.current = false; }, 0);
                      }
                    }}
                    lang={lesson.scene.language.code}
                    autoComplete="off"
                    autoCapitalize="off"
                    spellCheck={false}
                    required
                    maxLength={4000}
                    aria-describedby="lesson-typing-feedback"
                    readOnly={submitting || blocked || checked}
                  />
                </FieldErrorsProvider>
              </div>
              <button className="button primary" disabled={submitting || blocked || checked}>
                {submitting ? "Checking…" : "Check"}
              </button>
            </div>
            <p className="sr-only" id="lesson-typing-feedback" role="status">
              {characters && !feedback && `${characters.matchedPrefix} matching characters from the start, including spaces.`}
            </p>
          </form>
          <div className="lesson-controls lesson-navigation">
            <button
              type="button"
              className="button secondary"
              aria-keyshortcuts="Alt+R"
              title="Alt+R"
              onClick={replay}
            >
              <span aria-hidden="true">↻</span> Replay
            </button>
            {hasHint && (
              <button type="button" className="button" aria-expanded={showHint} aria-controls="lesson-hint"
                aria-keyshortcuts="Alt+H" title="Show letters · Alt+H" onClick={() => setShowHint(!showHint)}>
                Hint
              </button>
            )}
            {translations.length > 0 && (
              <button type="button" className="button" aria-expanded={showTranslations}
                aria-controls="lesson-translations" aria-keyshortcuts="Alt+T" title="Alt+T"
                onClick={() => setShowTranslations(!showTranslations)}>
                Translation
              </button>
            )}
            <button
              type="button" className="button" aria-keyshortcuts="Alt+S"
              disabled={submitting || blocked} onClick={restart}
              aria-label="Restart practice without resetting saved progress" title="Saved progress is kept"
            >
              Restart
            </button>
            <button
              type="button" className="button" aria-keyshortcuts="Alt+P" title="Alt+P"
              disabled={!previousExercise || submitting || blocked}
              onClick={() => previousExercise && chooseExercise(previousExercise, true)}
            >
              Previous
            </button>
            <details className="lesson-shortcuts">
              <summary aria-label="Keyboard shortcuts">Keys</summary>
              <p>Enter to check · Alt+R to replay{hasHint && " · Alt+H for hint"}
                {translations.length > 0 && " · Alt+T for translation"}
                {" · Alt+P for previous · Alt+N for next · Alt+S to restart"}</p>
            </details>
            <button
              type="button" className="button lesson-next" aria-keyshortcuts="Alt+N" title="Alt+N"
              disabled={!nextExercise || submitting || blocked}
              onClick={() => nextExercise && chooseExercise(nextExercise, true)}
            >
              Next
            </button>
          </div>
          <details className="lesson-settings">
            <summary>Practice settings</summary>
            <div className="lesson-settings-fields">
              <label>Mode <select aria-label="Mode" value={preferences.mode} onChange={(event) => {
                const mode = event.target.value;
                updatePreferences({ mode: mode === "easy" || mode === "hard" ? mode : "normal" });
                setShowHint(false);
              }}><option value="easy">Easy</option><option value="normal">Normal</option><option value="hard">Hard</option></select></label>
              <label>Speed <select aria-label="Speed" value={preferences.speed} onChange={(event) => updatePreferences({ speed: Number(event.target.value) })}>
                <option value={0.75}>0.75×</option><option value={1}>1×</option><option value={1.25}>1.25×</option>
              </select></label>
              <label>Translation language <select aria-label="Translation language" value={preferences.translation} onChange={(event) => {
                const value = event.target.value;
                updatePreferences({ translation: value === "uz" || value === "en" ? value : "ko" });
                setShowTranslations(false);
              }}>
                <option value="uz">Uzbek</option><option value="en">English</option><option value="ko">Korean</option>
              </select></label>
              <label className="lesson-loop"><input type="checkbox" checked={preferences.loop}
                onChange={(event) => updatePreferences({ loop: event.target.checked })} /> Automatic replay</label>
            </div>
          </details>
          {playbackNote && <p className="lesson-note" role="status">{playbackNote}</p>}
          <div className="lesson-result">
            {feedback && (
              <p className={`lesson-feedback lesson-feedback--${feedback.kind}`}
                role={feedback.kind === "error" || blocked ? "alert" : "status"}>
                {feedback.text}
                {feedback.kind === "incorrect" && !!feedback.characters?.matchedPrefix &&
                  ` ${feedback.characters.matchedPrefix} matching characters from the start, including spaces.`}
              </p>
            )}
            {blocked && <button className="button" onClick={onReload}>Reload lesson</button>}
            {feedback?.kind === "error" && (
              <button className="button" onClick={() => void loadProgress()}>Refresh progress</button>
            )}
            {progress?.completed && <span className="lesson-complete" role="status">Lesson complete</span>}
          </div>
          <p className="lesson-help" id="lesson-hint" hidden={!showHint || preferences.mode === "hard"}>
            {selected.hint || <span className="sr-only">First letters are shown in the answer field.</span>}
            {!!selected.answerPattern?.length &&
              <span className="sr-only"> {selected.answerPattern.map(({ firstLetter }) => firstLetter).join(", ")}</span>}
          </p>
          {translations.length > 0 && (
            <ul className="lesson-help" id="lesson-translations" hidden={!showTranslations}>
              {translations.map((translation) => (
                <li key={translation.languageCode}>
                  <strong>{translation.languageCode.toUpperCase()}</strong>{" "}
                  <span lang={translation.languageCode}>{translation.text}</span>
                </li>
              ))}
            </ul>
          )}
        </section>
      ) : (
        <FeedbackState kind="empty" title="No exercises yet">
          <Link className="button" href="/scenes">Browse scenes</Link>
        </FeedbackState>
      )}
      {lesson.scene.sourceAttribution && (
        <p className="lesson-attribution">{lesson.scene.sourceAttribution}</p>
      )}
    </article>
  );
}
