import type { LessonReader, LocalLessonWriter } from "../storage/index.js";

type LocalLessonStore = LessonReader & LocalLessonWriter;

import type { Lesson, LessonInput, ReviewQuestion, Understanding } from "../types.js";
import { assessLessonQuality, type LessonQualityResult } from "./quality.js";
import { validateLessonEdit, validateLessonInput } from "./validation.js";

export type LessonSource = "mcp" | "cli" | "summary" | "starter";

export type LessonAnswers = Readonly<Record<string, string | undefined>>;

export interface SavedLesson {
  lesson: Lesson;
  quality: LessonQualityResult;
}

export interface Lessons {
  save(draft: unknown, source: LessonSource): SavedLesson;
  review(id: string, answers: LessonAnswers, understanding: Understanding): Lesson;
  edit(id: string, changes: Partial<LessonInput>): Lesson;
  delete(id: string): boolean;
  supersede(oldId: string, newId: string, reason?: string): { old: Lesson; new: Lesson };
  reset(): void;
}

export interface LessonsOptions {
  store: LocalLessonStore;
  onChange: () => void;
}

export class LessonRejectedError extends Error {
  constructor(readonly quality: LessonQualityResult) {
    super(
      [
        "This lesson was not saved - it doesn't look like a learning-worthy fix yet:",
        ...quality.errors.map((message) => `- ${message}`),
      ].join("\n"),
    );
    this.name = "LessonRejectedError";
  }
}

const QUALITY_GATED_SOURCES: ReadonlySet<LessonSource> = new Set(["mcp", "summary"]);

export function createLessons({ store, onChange }: LessonsOptions): Lessons {
  return {
    save(draft, source) {
      const input = validateLessonInput(draft);
      const quality = assessLessonQuality(input);
      if (QUALITY_GATED_SOURCES.has(source) && quality.errors.length > 0) {
        throw new LessonRejectedError(quality);
      }
      const lesson = store.save(input);
      onChange();
      return { lesson, quality };
    },

    review(id, answers, understanding) {
      const lesson = requireLesson(store, id);
      const updated = store.updateReview(
        id,
        answerQuestions(lesson.reviewQuestions, answers),
        understanding,
      );
      onChange();
      return updated;
    },

    edit(id, changes) {
      const lesson = requireLesson(store, id);
      const updated = store.update(id, validateLessonEdit(lesson, changes));
      onChange();
      return updated;
    },

    delete(id) {
      const existed = store.delete(id);
      if (existed) onChange();
      return existed;
    },

    supersede(oldId, newId, reason) {
      const result = store.supersede(oldId, newId, reason);
      onChange();
      return result;
    },

    reset() {
      store.reset();
      onChange();
    },
  };
}

function requireLesson(store: LocalLessonStore, id: string): Lesson {
  const lesson = store.get(id);
  if (!lesson) throw new Error(`Lesson not found: ${id}`);
  return lesson;
}

function answerQuestions(questions: ReviewQuestion[], answers: LessonAnswers): ReviewQuestion[] {
  return questions.map((question) => {
    const answer = answers[question.id]?.trim();
    return {
      ...question,
      userAnswer: answer || undefined,
      status: answer ? "answered" : "skipped",
    };
  });
}
