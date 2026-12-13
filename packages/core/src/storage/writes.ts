import { randomUUID } from "node:crypto";
import type { DatabaseSync } from "node:sqlite";
import { DEFAULT_EASE } from "../review-schedule.js";
import type { Lesson, LessonInput } from "../types.js";
import {
  KEEP_LOCAL_WHEN_MISSING,
  LESSON_COLUMNS,
  lessonEdit,
  lessonToRow,
  type SqlValue,
} from "./codec.js";

export function newLesson(input: LessonInput, now: Date): Lesson {
  return {
    id: randomUUID(),
    createdAt: now.toISOString(),
    updatedAt: now.toISOString(),
    tool: input.tool ?? "manual",
    projectPath: input.projectPath ?? process.cwd(),
    title: input.title,
    originalPrompt: input.originalPrompt ?? "",
    problem: input.problem,
    mistake: input.mistake,
    rootCause: input.rootCause,
    fixSummary: input.fixSummary,
    context: input.context,
    conceptExplanation: input.conceptExplanation,
    howToSpot: input.howToSpot,
    relatedPitfalls: input.relatedPitfalls,
    takeaway: input.takeaway,
    mistakePattern: input.mistakePattern,
    whenNotApplicable: input.whenNotApplicable,
    concepts: input.concepts,
    filesChanged: input.filesChanged ?? [],
    codeExample: input.codeExample,
    badCodeExample: input.badCodeExample,
    goodCodeExample: input.goodCodeExample,
    codeExplanation: input.codeExplanation,
    practiceTask: input.practiceTask,
    reviewQuestions: input.reviewQuestions.map((q) => ({
      id: randomUUID(),
      ...q,
      status: "unanswered",
    })),
    understanding: input.understanding ?? "unknown",
    nextReviewAt: input.nextReviewAt ?? addDays(now, 1).toISOString(),
    reviewCount: 0,
    ease: DEFAULT_EASE,
    lastIntervalDays: null,
    sourceDiff: input.sourceDiff,
    tags: input.tags ?? [],
    status: "active",
  };
}

const PLACEHOLDERS = LESSON_COLUMNS.map(() => "?").join(", ");

export function insertLessonRow(db: DatabaseSync, lesson: Lesson): void {
  db.prepare(`INSERT INTO lessons (${LESSON_COLUMNS.join(", ")}) VALUES (${PLACEHOLDERS})`).run(
    ...lessonToRow(lesson),
  );
}

const KEEP_LOCAL_COLUMNS = new Set(KEEP_LOCAL_WHEN_MISSING.map(({ column }) => column));
const UPSERT_ASSIGNMENTS = LESSON_COLUMNS.filter((column) => column !== "id")
  .map((column) =>
    KEEP_LOCAL_COLUMNS.has(column)
      ? `${column}=CASE WHEN ? THEN excluded.${column} ELSE lessons.${column} END`
      : `${column}=excluded.${column}`,
  )
  .join(", ");

export function upsertLessonRow(db: DatabaseSync, lesson: Lesson): void {
  db.prepare(
    `INSERT INTO lessons (${LESSON_COLUMNS.join(", ")}) VALUES (${PLACEHOLDERS})
     ON CONFLICT(id) DO UPDATE SET ${UPSERT_ASSIGNMENTS}`,
  ).run(
    ...lessonToRow(lesson),
    ...KEEP_LOCAL_WHEN_MISSING.map(({ field }) => (Object.hasOwn(lesson, field) ? 1 : 0)),
  );
}

export function lessonUpdate(partial: Partial<LessonInput>): {
  sets: string[];
  params: SqlValue[];
} {
  const edit = lessonEdit(partial);
  return {
    sets: ["updated_at = ?", ...edit.map(([column]) => `${column} = ?`)],
    params: [new Date().toISOString(), ...edit.map(([, value]) => value)],
  };
}

export function addDays(date: Date, days: number): Date {
  return new Date(date.getTime() + days * 24 * 60 * 60 * 1000);
}
