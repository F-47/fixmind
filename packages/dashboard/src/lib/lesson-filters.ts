import { weekStartOf } from "./format";
import { normalizeText } from "./practice-text";
import type { DashboardLesson, Understanding } from "./types";

export type DateFilter = "all" | "7d" | "30d" | "90d" | "older";
export type LessonStatusFilter = "all" | "active" | "superseded";
export type LearningStateFilter = "all" | "learning" | "understood";
export type UnderstandingFilter = "all" | Understanding;

export interface LessonFilterState {
  query: string;
  learningState: LearningStateFilter;
  understanding: UnderstandingFilter;
  status: LessonStatusFilter;
  client: string;
  concept: string;
  pattern: string;
  file: string;
  date: DateFilter;
  week: string;
}

export const DEFAULT_LESSON_FILTERS: LessonFilterState = {
  query: "",
  learningState: "all",
  understanding: "all",
  status: "all",
  client: "all",
  concept: "",
  pattern: "",
  file: "",
  date: "all",
  week: "",
};

export const LEARNING_STATE_OPTIONS: Array<[LearningStateFilter, string]> = [
  ["all", "All states"],
  ["learning", "Not learned"],
  ["understood", "Learned"],
];
export const UNDERSTANDING_OPTIONS: Array<[UnderstandingFilter, string]> = [
  ["all", "Any level"],
  ["understood", "Understood"],
  ["partial", "Partial"],
  ["copied_blindly", "Copied blindly"],
  ["unknown", "Unknown"],
];
export const DATE_OPTIONS: Array<[DateFilter, string]> = [
  ["all", "Any time"],
  ["7d", "Last 7 days"],
  ["30d", "Last 30 days"],
  ["90d", "Last 90 days"],
  ["older", "Older than 90 days"],
];
export const STATUS_OPTIONS: Array<[LessonStatusFilter, string]> = [
  ["all", "All lessons"],
  ["active", "Active"],
  ["superseded", "Superseded"],
];

const FILTER_KEYS = Object.keys(DEFAULT_LESSON_FILTERS) as Array<keyof LessonFilterState>;
const paramName = (key: keyof LessonFilterState) => (key === "client" ? "model" : key);

const oneOf = <T extends string>(options: Array<[T, string]>, value: string | null): T =>
  options.find(([option]) => option === value)?.[0] ?? options[0][0];

export function filtersFromParams(params: URLSearchParams): LessonFilterState {
  const week = params.get("week") ?? "";
  return {
    query: params.get("query") ?? "",
    learningState: oneOf(LEARNING_STATE_OPTIONS, params.get("learningState")),
    understanding: oneOf(UNDERSTANDING_OPTIONS, params.get("understanding")),
    status: oneOf(STATUS_OPTIONS, params.get("status")),
    client: params.get("model") ?? DEFAULT_LESSON_FILTERS.client,
    concept: params.get("concept") ?? "",
    pattern: params.get("pattern") ?? "",
    file: params.get("file") ?? "",
    date: oneOf(DATE_OPTIONS, params.get("date")),
    week: Number.isNaN(Date.parse(`${week}T00:00:00Z`)) ? "" : week,
  };
}

export function filtersToParams(filters: LessonFilterState): URLSearchParams {
  const params = new URLSearchParams();
  for (const key of FILTER_KEYS) {
    if (filters[key] !== DEFAULT_LESSON_FILTERS[key]) params.set(paramName(key), filters[key]);
  }
  return params;
}

export function hasActiveFilters(filters: LessonFilterState): boolean {
  return FILTER_KEYS.some((key) => filters[key] !== DEFAULT_LESSON_FILTERS[key]);
}

export function filterLessons(
  lessons: DashboardLesson[],
  filters: LessonFilterState,
  now = new Date(),
): DashboardLesson[] {
  const query = normalizeText(filters.query);
  const queryTerms = tokenize(query);
  return lessons.filter(
    (lesson) =>
      matchesStatus(lesson, filters.status) &&
      matchesLearningState(lesson, filters.learningState) &&
      matchesUnderstanding(lesson, filters.understanding) &&
      matchesExactTool(lesson, filters.client) &&
      matchesDate(lesson.createdAt, filters.date, now) &&
      (!filters.week || weekStartOf(lesson.createdAt) === filters.week) &&
      matchesText(lesson, query, queryTerms) &&
      matchesFieldText(lesson.concepts, filters.concept) &&
      matchesFieldText(lesson.filesChanged, filters.file) &&
      matchesPattern(lesson, filters.pattern),
  );
}

function matchesStatus(lesson: DashboardLesson, filter: LessonStatusFilter): boolean {
  return filter === "all" || lesson.status === filter;
}

function matchesLearningState(lesson: DashboardLesson, filter: LearningStateFilter): boolean {
  if (filter === "all") return true;
  if (filter === "learning") return lesson.understanding !== "understood";
  return lesson.understanding === "understood";
}

function matchesUnderstanding(lesson: DashboardLesson, filter: UnderstandingFilter): boolean {
  return filter === "all" || lesson.understanding === filter;
}

function matchesExactTool(lesson: DashboardLesson, filter: string): boolean {
  return filter === "all" || lesson.tool === filter;
}

function matchesDate(value: string, filter: DateFilter, now: Date): boolean {
  if (filter === "all") return true;
  const ageDays = Math.floor((now.getTime() - Date.parse(value)) / 86_400_000);
  if (filter === "7d") return ageDays <= 7;
  if (filter === "30d") return ageDays <= 30;
  if (filter === "90d") return ageDays <= 90;
  return ageDays > 90;
}

function matchesText(lesson: DashboardLesson, query: string, terms: string[]): boolean {
  if (!query) return true;
  const haystack = normalizeText(
    [
      lesson.title,
      lesson.problem,
      lesson.mistake,
      lesson.rootCause,
      lesson.fixSummary,
      lesson.takeaway ?? "",
      lesson.mistakePattern ?? "",
      lesson.tool,
      lesson.projectPath,
      lesson.concepts.join(" "),
      lesson.filesChanged.join(" "),
      lesson.tags.map((tag) => tag.name).join(" "),
      lesson.context ?? "",
      lesson.conceptExplanation ?? "",
      lesson.howToSpot ?? "",
      lesson.relatedPitfalls ?? "",
    ].join(" "),
  );
  if (terms.length === 0) return haystack.includes(query);
  return terms.every((term) => haystack.includes(term));
}

function matchesFieldText(values: string[], filter: string): boolean {
  const trimmed = filter.trim();
  if (!trimmed) return true;
  const needle = normalizeText(trimmed);
  return values.some((value) => normalizeText(value).includes(needle));
}

function matchesPattern(lesson: DashboardLesson, filter: string): boolean {
  const trimmed = filter.trim();
  if (!trimmed) return true;
  const needle = normalizeText(trimmed);
  return normalizeText(
    [
      lesson.mistakePattern ?? "",
      lesson.displayPattern,
      lesson.mistake,
      lesson.rootCause,
      lesson.fixSummary,
    ].join(" "),
  ).includes(needle);
}

function tokenize(query: string): string[] {
  return query
    .split(" ")
    .map((term) => term.trim())
    .filter((term) => term.length > 2);
}
