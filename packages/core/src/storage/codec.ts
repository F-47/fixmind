import { DEFAULT_EASE } from "../review-schedule.js";
import type { Lesson, LessonInput, Tag } from "../types.js";

export type SqlValue = string | number | null;
export type LessonRow = Record<string, SqlValue>;

type FieldKind = "text" | "optionalText" | "json" | "number" | "nullableNumber";

interface FieldSpec {
  column: string;
  kind: FieldKind;
  editable?: true;
  keepLocalWhenMissing?: true;
  writeDefault?: number;
}

const text = (column: string): FieldSpec => ({ column, kind: "text" });
const optionalText = (column: string): FieldSpec => ({ column, kind: "optionalText" });
const editable = (spec: FieldSpec): FieldSpec => ({ ...spec, editable: true });
const articleSection = (column: string): FieldSpec => ({
  column,
  kind: "optionalText",
  editable: true,
  keepLocalWhenMissing: true,
});

const LESSON_FIELDS = {
  id: text("id"),
  createdAt: text("created_at"),
  updatedAt: text("updated_at"),
  tool: text("tool"),
  projectPath: text("project_path"),
  title: editable(text("title")),
  originalPrompt: text("original_prompt"),
  problem: editable(text("problem")),
  mistake: editable(text("mistake")),
  rootCause: editable(text("root_cause")),
  fixSummary: editable(text("fix_summary")),
  context: articleSection("context"),
  conceptExplanation: articleSection("concept_explanation"),
  howToSpot: articleSection("how_to_spot"),
  relatedPitfalls: articleSection("related_pitfalls"),
  takeaway: editable(optionalText("takeaway")),
  mistakePattern: editable(optionalText("mistake_pattern")),
  whenNotApplicable: editable(optionalText("when_not_applicable")),
  concepts: { column: "concepts", kind: "json", editable: true },
  filesChanged: { column: "files_changed", kind: "json", editable: true },
  codeExample: editable(optionalText("code_example")),
  badCodeExample: editable(optionalText("bad_code_example")),
  goodCodeExample: editable(optionalText("good_code_example")),
  codeExplanation: editable(optionalText("code_explanation")),
  practiceTask: editable(optionalText("practice_task")),
  reviewQuestions: { column: "review_questions", kind: "json" },
  understanding: editable(text("understanding")),
  nextReviewAt: text("next_review_at"),
  reviewCount: { column: "review_count", kind: "number" },
  ease: { column: "ease", kind: "number", writeDefault: DEFAULT_EASE },
  lastIntervalDays: { column: "last_interval_days", kind: "nullableNumber" },
  sourceDiff: optionalText("source_diff"),
  tags: { column: "tags", kind: "json", editable: true },
  status: text("status"),
  supersededBy: optionalText("superseded_by"),
  supersedes: optionalText("supersedes"),
  supersedeReason: optionalText("supersede_reason"),
} satisfies Record<keyof Lesson, FieldSpec>;

const FIELDS = Object.entries(LESSON_FIELDS) as Array<[keyof Lesson, FieldSpec]>;

export const LESSON_COLUMNS = FIELDS.map(([, spec]) => spec.column);

export const KEEP_LOCAL_WHEN_MISSING = FIELDS.filter(([, spec]) => spec.keepLocalWhenMissing).map(
  ([field, spec]) => ({ field, column: spec.column }),
);

function encode(spec: FieldSpec, value: unknown): SqlValue {
  switch (spec.kind) {
    case "json":
      return JSON.stringify(value);
    case "optionalText":
    case "nullableNumber":
      return (value ?? null) as SqlValue;
    case "number":
      return (value ?? spec.writeDefault) as SqlValue;
    case "text":
      return value as SqlValue;
  }
}

function decode(field: keyof Lesson, spec: FieldSpec, value: SqlValue): unknown {
  switch (spec.kind) {
    case "json": {
      const parsed: unknown = JSON.parse(value as string);
      return field === "tags" ? normalizeTags(parsed) : parsed;
    }
    case "optionalText":
      return value ?? undefined;
    case "nullableNumber":
      return value ?? null;
    case "number":
    case "text":
      return value;
  }
}

export function lessonToRow(lesson: Lesson): SqlValue[] {
  return FIELDS.map(([field, spec]) => encode(spec, lesson[field]));
}

export function lessonFromRow(row: LessonRow): Lesson {
  const lesson: Record<string, unknown> = {};
  for (const [field, spec] of FIELDS) lesson[field] = decode(field, spec, row[spec.column]);
  return lesson as unknown as Lesson;
}

export function lessonEdit(changes: Partial<LessonInput>): Array<[column: string, SqlValue]> {
  const values = changes as Partial<Record<keyof Lesson, unknown>>;
  const edit: Array<[string, SqlValue]> = [];
  for (const [field, spec] of FIELDS) {
    const value = values[field];
    if (!spec.editable || value === undefined) continue;
    edit.push([
      spec.column,
      spec.kind === "optionalText" ? (value as string) || null : encode(spec, value),
    ]);
  }
  return edit;
}

export function toSyncPayload(lesson: Lesson): Record<string, unknown> {
  const payload: Record<string, unknown> = { ...lesson };
  for (const { field } of KEEP_LOCAL_WHEN_MISSING) payload[field] = lesson[field] ?? null;
  return payload;
}

export function hasLessonShape(value: unknown): value is Lesson {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return false;
  const record = value as Record<string, unknown>;
  return FIELDS.every(([field, spec]) => fitsSpec(spec, record[field]));
}

function fitsSpec(spec: FieldSpec, value: unknown): boolean {
  switch (spec.kind) {
    case "text":
      return typeof value === "string";
    case "optionalText":
      return value === undefined || value === null || typeof value === "string";
    case "json":
      return Array.isArray(value);
    case "number":
      return (spec.writeDefault !== undefined && value === undefined) || isFiniteNumber(value);
    case "nullableNumber":
      return value === undefined || value === null || isFiniteNumber(value);
  }
}

function isFiniteNumber(value: unknown): boolean {
  return typeof value === "number" && Number.isFinite(value);
}

function normalizeTags(raw: unknown): Tag[] {
  return (raw as Array<Tag | string>).map((item) =>
    typeof item === "string" ? { name: item } : item,
  );
}
