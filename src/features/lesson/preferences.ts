export type LessonMode = "easy" | "normal" | "hard";
export type TranslationLanguage = "uz" | "en" | "ko";
export type LessonPreferences = { mode: LessonMode; translation: TranslationLanguage; speed: number; loop: boolean };

export const lessonPreferences: LessonPreferences = { mode: "normal", translation: "ko", speed: 1, loop: false };

export function readLessonPreferences(): LessonPreferences {
  try {
    const raw = JSON.parse(window.localStorage.getItem("lingora.lesson.preferences") ?? "{}") as Partial<LessonPreferences>;
    return {
      mode: raw.mode === "easy" || raw.mode === "hard" ? raw.mode : "normal",
      translation: raw.translation === "uz" || raw.translation === "en" ? raw.translation : "ko",
      speed: raw.speed === 0.75 || raw.speed === 1.25 ? raw.speed : 1,
      loop: raw.loop === true,
    };
  } catch {
    return lessonPreferences;
  }
}

export function saveLessonPreferences(value: LessonPreferences) {
  try { window.localStorage.setItem("lingora.lesson.preferences", JSON.stringify(value)); }
  catch { /* Practice remains available when storage is unavailable. */ }
}
