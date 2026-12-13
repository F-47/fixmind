import { hasLessonShape } from "../storage/index.js";
import type { Lesson } from "../types.js";

export const EPOCH = "1970-01-01T00:00:00.000Z";

export function isSyncedLesson(value: unknown): value is Lesson {
  return hasLessonShape(value);
}

export function instant(timestamp: string): number {
  return Date.parse(timestamp);
}
