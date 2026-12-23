import type { Lesson } from "./types.js";

export interface Reschedule {
  id: string;
  nextReviewAt: string;
}

export interface BacklogSpread {
  changes: Reschedule[];
  days: number;
}

export function startOfLocalDay(now: Date): Date {
  return new Date(now.getFullYear(), now.getMonth(), now.getDate());
}

export function remainingToday(dailyLimit: number, reviewedToday: number): number {
  return Math.max(0, dailyLimit - reviewedToday);
}

export function planBacklogSpread(
  dueLessons: Lesson[],
  dailyLimit: number,
  reviewedToday: number,
  now: Date,
): BacklogSpread {
  const ordered = [...dueLessons].sort(
    (a, b) => Date.parse(a.nextReviewAt) - Date.parse(b.nextReviewAt) || a.id.localeCompare(b.id),
  );
  const later = ordered.slice(remainingToday(dailyLimit, reviewedToday));
  const today = startOfLocalDay(now);
  const changes = later.map((lesson, index) => {
    const day = new Date(today);
    day.setDate(day.getDate() + 1 + Math.floor(index / dailyLimit));
    return { id: lesson.id, nextReviewAt: day.toISOString() };
  });
  return { changes, days: Math.ceil(later.length / dailyLimit) };
}
