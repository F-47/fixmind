import type { Lessons } from "../lessons/index.js";
import { validateLessonInput } from "../lessons/index.js";
import type { LessonStore } from "../storage/index.js";
import type { Lesson, LessonInput } from "../types.js";
import { ASYNC_AND_UI_LESSONS } from "./async-and-ui.js";
import { SAFETY_AND_CORRECTNESS_LESSONS } from "./safety-and-correctness.js";

export const STARTER_TAG = "fixmind-starter";

const STARTER_LESSONS = [...ASYNC_AND_UI_LESSONS, ...SAFETY_AND_CORRECTNESS_LESSONS];

export function starterLessonInputs(now = new Date()): LessonInput[] {
  return STARTER_LESSONS.map((spec, index) =>
    validateLessonInput({
      tool: "fixmind",
      projectPath: "fixmind://starter",
      originalPrompt: "",
      sourceDiff: undefined,
      tags: [{ name: STARTER_TAG }],
      understanding: "unknown",
      nextReviewAt: new Date(now.getTime() + (index + 1) * 60 * 60 * 1000).toISOString(),
      ...spec,
    }),
  );
}

export function isStarterLesson(lesson: Lesson): boolean {
  return lesson.tags.some((tag) => tag.name === STARTER_TAG);
}

export function installStarterLessons(
  store: LessonStore,
  lessons: Lessons,
): {
  installed: number;
  skipped: boolean;
} {
  if (store.list(Number.MAX_SAFE_INTEGER).some(isStarterLesson)) {
    return { installed: 0, skipped: true };
  }
  for (const input of starterLessonInputs()) {
    lessons.save(input, "starter");
  }
  return { installed: STARTER_LESSONS.length, skipped: false };
}

export function starterLessonCount(): number {
  return STARTER_LESSONS.length;
}
