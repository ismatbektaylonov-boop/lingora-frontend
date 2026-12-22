import type { Lesson, LessonExercise } from "@/api/client";
import type { DialogueGate, LessonTimeline } from "@/features/video/lesson-playback";

type Source = { videoId: string; gates: DialogueGate[] };

export type SourceTimeline = LessonTimeline & { sourceIndex: number; autoplay?: boolean };

const originalVideo = "B-KrktB83c8";
const firstClip = "5etBtfPQUsY";
const secondClip = "HTi9MKxCFp4";

// The fight matches the original timing through dialogue 41. The Family
// Flicks cut starts with both "Never" lines and edits the exchange that follows.
const familyFlicksTiming = [
  [1_000, 3_170], [3_610, 5_450], [5_740, 7_010],
  [13_000, 14_300], [16_000, 18_100], [18_200, 24_100],
  [24_500, 26_100], [27_000, 28_200], [28_300, 29_300],
  [29_400, 30_600], [30_700, 31_700], [31_800, 32_600],
  [32_600, 34_400], [34_500, 38_300], [38_400, 39_500],
  [39_500, 42_000], [58_000, 59_800],
] as const;

function gate(exercise: LessonExercise): DialogueGate {
  return { id: exercise.dialogueId, startMs: exercise.startMs, endMs: exercise.endMs };
}

export function lessonSources(lesson: Lesson): Source[] {
  const { scene, exercises } = lesson;
  const expectedCut = scene.slug === "kung-fu-panda-shifu-tai-lung-test" &&
    scene.video.videoId === originalVideo && exercises.length === 58 &&
    exercises.every((exercise, index) => exercise.order === index + 1) &&
    exercises[0]?.startMs === 12_910 && exercises[41]?.startMs === 244_440 &&
    exercises[57]?.endMs === 288_440;
  if (!expectedCut) return [{ videoId: scene.video.videoId, gates: exercises.map(gate) }];

  return [
    { videoId: firstClip, gates: exercises.slice(0, 41).map(gate) },
    {
      videoId: secondClip,
      gates: exercises.slice(41).map(({ dialogueId }, index) => {
        const [startMs, endMs] = familyFlicksTiming[index];
        return { id: dialogueId, startMs, endMs };
      }),
    },
  ];
}

export function dialogueTimeline(sources: Source[], id: string | undefined, key: number): SourceTimeline {
  const sourceIndex = Math.max(0, sources.findIndex(({ gates }) => gates.some((item) => item.id === id)));
  const gates = sources[sourceIndex].gates;
  const index = gates.findIndex((item) => item.id === id);
  return { sourceIndex, key, startMs: gates[index - 1]?.endMs ?? 0, gate: gates[index] ?? null };
}

export function followingSource(
  sources: Source[], sourceIndex: number, completed: Set<string>, key: number,
): SourceTimeline | null {
  const following = sources[sourceIndex + 1];
  if (!following) return null;
  return {
    sourceIndex: sourceIndex + 1,
    key,
    startMs: 0,
    gate: following.gates.find(({ id }) => !completed.has(id)) ?? null,
    autoplay: true,
  };
}
