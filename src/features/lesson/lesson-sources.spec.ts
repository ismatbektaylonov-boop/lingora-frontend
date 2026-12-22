import { describe, expect, it } from "vitest";
import type { Lesson, LessonExercise } from "@/api/client";
import { dialogueTimeline, followingSource, lessonSources } from "./lesson-sources";

const exercises: LessonExercise[] = Array.from({ length: 58 }, (_, index) => ({
  dialogueId: `dialogue-${index + 1}`,
  order: index + 1,
  startMs: index === 0 ? 12_910 : index === 41 ? 244_440 : 20_000 + index * 4000,
  endMs: index === 57 ? 288_440 : 22_000 + index * 4000,
  speaker: null,
  hint: null,
  translations: [],
}));

const lesson = {
  scene: {
    slug: "kung-fu-panda-shifu-tai-lung-test",
    video: { videoId: "B-KrktB83c8" },
  },
  exercises,
} as Lesson;

describe("Kung Fu Panda lesson sources", () => {
  it("preserves all dialogue IDs and uses nonoverlapping clip-local checkpoints", () => {
    const [first, second] = lessonSources(lesson);
    expect([first.videoId, second.videoId]).toEqual(["5etBtfPQUsY", "HTi9MKxCFp4"]);
    expect(first.gates).toHaveLength(41);
    expect(second.gates).toHaveLength(17);
    expect([...first.gates, ...second.gates].map(({ id }) => id))
      .toEqual(exercises.map(({ dialogueId }) => dialogueId));
    for (const [index, item] of second.gates.entries()) {
      expect(item.startMs).toBeGreaterThanOrEqual(second.gates[index - 1]?.endMs ?? 0);
      expect(item.endMs).toBeGreaterThan(item.startMs);
    }
  });

  it("resumes within the right clip using the previous dialogue’s local timestamp", () => {
    const sources = lessonSources(lesson);
    expect(dialogueTimeline(sources, "dialogue-42", 3)).toMatchObject({ sourceIndex: 1, startMs: 0 });
    expect(dialogueTimeline(sources, "dialogue-43", 4)).toMatchObject({
      sourceIndex: 1,
      startMs: sources[1].gates[0].endMs,
    });
  });

  it("starts the next clip at zero and skips answer checkpoints already saved", () => {
    const sources = lessonSources(lesson);
    const completed = new Set(["dialogue-42", "dialogue-43"]);
    expect(followingSource(sources, 0, completed, 2)).toEqual({
      sourceIndex: 1,
      startMs: 0,
      key: 2,
      gate: sources[1].gates[2],
      autoplay: true,
    });
    expect(followingSource(sources, 1, completed, 3)).toBeNull();
  });

  it("uses the original video if the authored cut has changed", () => {
    const changed = { ...lesson, exercises: exercises.slice(0, 57) };
    expect(lessonSources(changed)).toHaveLength(1);
    expect(lessonSources(changed)[0].videoId).toBe("B-KrktB83c8");
  });
});
