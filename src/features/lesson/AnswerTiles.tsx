import { useEffect, useRef } from "react";
import type { CharacterFeedback, LessonExercise } from "@/api/client";

const graphemes = new Intl.Segmenter(undefined, { granularity: "grapheme" });
const apostrophe = /^['\u2018\u2019\u02bc\uff07]$/u;
const separator = /^[\s\p{P}]+$/u;

export function AnswerTiles({
  answer,
  pattern,
  feedback,
  correct,
  reveal,
  selection,
}: {
  answer: string;
  pattern: LessonExercise["answerPattern"];
  feedback?: CharacterFeedback;
  correct: boolean;
  reveal: boolean;
  selection: { start: number; end: number };
}) {
  const typed = Array.from(graphemes.segment(answer));
  const checked = Array.from(graphemes.segment(feedback?.checkedAnswer ?? ""), ({ segment }) => segment);
  const slots = pattern?.flatMap(({ length, firstLetter }, word) => [
    ...(word ? [" "] : []),
    ...Array.from({ length }, (_, index) => index === 0 && reveal ? firstLetter : ""),
  ]) ?? [];
  const tileRow = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const row = tileRow.current;
    const tile = row?.querySelector<HTMLElement>("[data-caret]");
    if (!row || !tile) return;
    const relative = tile.getBoundingClientRect().top - row.getBoundingClientRect().top;
    if (relative < 0) row.scrollTop += relative;
    else if (relative + tile.offsetHeight > row.clientHeight) {
      row.scrollTop += relative + tile.offsetHeight - row.clientHeight;
    }
  }, [answer, selection]);
  let position = 0;

  return (
    <div className="lesson-tiles" ref={tileRow} aria-hidden="true">
      {Array.from({ length: Math.max(typed.length + (slots.length <= typed.length ? 1 : 0), slots.length) }, (_, index) => {
        const character = typed[index]?.segment;
        const isSeparator = !!character && separator.test(character) && !apostrophe.test(character);
        const space = character === undefined ? slots[index] === " " : /^\s$/u.test(character);
        const counts = !!character && !apostrophe.test(character) &&
          (!isSeparator || checked[position] === " ");
        const state = !character ? undefined
          : correct || (counts && feedback && position < feedback.matchedPrefix) ? "correct"
          : counts && feedback && position === feedback.matchedPrefix ? "incorrect" : undefined;
        if (counts) position++;
        const offset = typed[index]?.index ?? (index === typed.length ? answer.length : -1);
        const selected = offset >= selection.start && offset < selection.end;

        return (
          <span
            key={index}
            className="lesson-tile"
            data-state={state}
            data-space={space || undefined}
            data-hint={(!character && !!slots[index] && !space) || undefined}
            data-caret={(selection.start === selection.end && offset === selection.start) || undefined}
            data-selected={selected || undefined}
          >
            {space ? "\u00a0" : character ?? (slots[index] || "＿")}
          </span>
        );
      })}
    </div>
  );
}
