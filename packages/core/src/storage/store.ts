import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { DEFAULT_CONFIG } from "../config.js";
import { applyMigrations, hasFtsIndex } from "../migrations.js";
import { configPath, databasePath, dataDirectory } from "../paths.js";
import type { Reschedule } from "../review-plan.js";
import { nextReviewSchedule } from "../review-schedule.js";
import type {
  ConceptStat,
  Lesson,
  LessonInput,
  MistakeStat,
  ReviewQuestion,
  Understanding,
} from "../types.js";
import { type LessonRow, lessonFromRow } from "./codec.js";
import { searchLessons, textCandidates } from "./search.js";
import { addDays, insertLessonRow, lessonUpdate, newLesson, upsertLessonRow } from "./writes.js";

export interface Tombstone {
  lessonId: string;
  deletedAt: string;
}

export function lessonRank(lesson: Lesson): number {
  return lesson.reviewCount * 10 + Date.parse(lesson.updatedAt) / 1_000_000_000;
}

export interface LessonReader {
  get(id: string): Lesson | undefined;
  list(limit?: number): Lesson[];
  topReviewed(limit: number): Lesson[];
  textCandidates(terms: string[]): Lesson[];
  contentVersion(now: Date): string;
  search(query: string, options?: { includeSuperseded?: boolean }): Lesson[];
  due(now?: Date): Lesson[];
  reviewsSince(timestamp: Date): number;
  conceptStats(exclude?: (lesson: Lesson) => boolean): ConceptStat[];
  mistakeStats(exclude?: (lesson: Lesson) => boolean): MistakeStat[];
}

export interface LocalLessonWriter {
  save(input: LessonInput): Lesson;
  updateReview(id: string, questions: ReviewQuestion[], understanding: Understanding): Lesson;
  update(id: string, partial: Partial<LessonInput>): Lesson;
  delete(id: string): boolean;
  reset(): void;
  reschedule(changes: readonly Reschedule[]): void;
  supersede(oldId: string, newId: string, reason?: string): { old: Lesson; new: Lesson };
}

export interface RemoteLessonApplier {
  updatedSince(timestamp: string): Lesson[];
  upsertFromRemote(lesson: Lesson): void;
  deleteFromRemote(id: string): void;
  tombstones(): Tombstone[];
  clearTombstones(tombstones: Tombstone[]): void;
}

export type SyncedLessonStore = LessonReader & RemoteLessonApplier;

export interface LessonStore extends LessonReader, LocalLessonWriter, RemoteLessonApplier {
  close(): void;
}

export function initializeDataDirectory(): { directory: string; database: string; config: string } {
  const directory = dataDirectory();
  fs.mkdirSync(directory, { recursive: true, mode: 0o700 });
  const config = configPath();
  if (!fs.existsSync(config)) {
    fs.writeFileSync(config, `${JSON.stringify(DEFAULT_CONFIG, null, 2)}\n`, "utf8");
  }
  return { directory, database: databasePath(), config };
}

export function createLessonStore(filePath = databasePath()): LessonStore {
  fs.mkdirSync(path.dirname(filePath), { recursive: true, mode: 0o700 });
  const db = new DatabaseSync(filePath);
  // Let a concurrent CLI/desktop writer finish before surfacing SQLITE_BUSY.
  db.exec("PRAGMA busy_timeout = 5000");
  applyMigrations(db, filePath);
  const ftsEnabled = hasFtsIndex(db);

  const inTransaction = <T>(work: () => T): T => {
    db.exec("BEGIN");
    try {
      const result = work();
      db.exec("COMMIT");
      return result;
    } catch (error) {
      rollbackKeepingError(db, error);
    }
  };

  const recordTombstone = db.prepare(
    "INSERT OR REPLACE INTO lesson_tombstones (lesson_id, deleted_at) VALUES (?, ?)",
  );

  const insertLesson = (input: LessonInput, self: LessonStore): Lesson => {
    const now = new Date();
    const lesson = newLesson(input, now);
    insertLessonRow(db, lesson);

    if (input.supersedesLessonId && self.get(input.supersedesLessonId)) {
      self.supersede(input.supersedesLessonId, lesson.id, input.supersedeReason);
      lesson.supersedes = input.supersedesLessonId;
      lesson.supersedeReason = input.supersedeReason;
    }

    return lesson;
  };

  return {
    save(input: LessonInput): Lesson {
      return inTransaction(() => insertLesson(input, this));
    },

    get(id: string): Lesson | undefined {
      const row = db.prepare("SELECT * FROM lessons WHERE id = ?").get(id) as unknown as
        | LessonRow
        | undefined;
      return row ? lessonFromRow(row) : undefined;
    },

    list(limit = 20): Lesson[] {
      return (
        db
          .prepare("SELECT * FROM lessons ORDER BY created_at DESC LIMIT ?")
          .all(limit) as unknown as LessonRow[]
      ).map(lessonFromRow);
    },

    topReviewed(limit: number): Lesson[] {
      return (
        db
          .prepare(
            `SELECT * FROM lessons WHERE status = 'active' AND review_count > 0
             ORDER BY (review_count * 10 + (julianday(updated_at) - 2440587.5) * 0.0864) DESC
             LIMIT ?`,
          )
          .all(limit) as unknown as LessonRow[]
      ).map(lessonFromRow);
    },

    textCandidates(terms: string[]): Lesson[] {
      return textCandidates(db, ftsEnabled, terms, () =>
        this.list(Number.MAX_SAFE_INTEGER).filter(
          (lesson) => lesson.status === "active" && lesson.reviewCount > 0,
        ),
      );
    },

    contentVersion(now: Date): string {
      const row = db
        .prepare(
          `SELECT count(*) AS count,
                  coalesce(sum(CAST((julianday(updated_at) - 2440587.5) * 86400000 AS INTEGER)), 0) AS updatedSum,
                  (SELECT min(next_review_at) FROM lessons WHERE next_review_at > ?) AS nextDue,
                  (SELECT min(julianday(max(created_at, updated_at)) + 7)
                     FROM lessons
                    WHERE julianday(max(created_at, updated_at)) + 7 > julianday(?)) AS nextWeeklyExpiry,
                  (SELECT min(julianday(max(created_at, updated_at)) + 30)
                     FROM lessons
                    WHERE julianday(max(created_at, updated_at)) + 30 > julianday(?)) AS nextMonthlyExpiry
           FROM lessons`,
        )
        .get(now.toISOString(), now.toISOString(), now.toISOString()) as unknown as {
        count: number;
        updatedSum: number;
        nextDue: string | null;
        nextWeeklyExpiry: number | null;
        nextMonthlyExpiry: number | null;
      };
      return [
        row.count,
        row.updatedSum,
        row.nextDue ?? "none",
        row.nextWeeklyExpiry ?? "none",
        row.nextMonthlyExpiry ?? "none",
      ].join(":");
    },

    updatedSince(timestamp: string): Lesson[] {
      return (
        db
          .prepare("SELECT * FROM lessons WHERE updated_at > ? ORDER BY updated_at ASC")
          .all(timestamp) as unknown as LessonRow[]
      ).map(lessonFromRow);
    },

    upsertFromRemote(lesson: Lesson): void {
      upsertLessonRow(db, lesson);
    },

    search(query: string, options: { includeSuperseded?: boolean } = {}): Lesson[] {
      return searchLessons(db, ftsEnabled, query, options);
    },

    due(now = new Date()): Lesson[] {
      return (
        db
          .prepare(
            "SELECT * FROM lessons WHERE next_review_at <= ? AND status != 'superseded' ORDER BY next_review_at ASC",
          )
          .all(now.toISOString()) as unknown as LessonRow[]
      ).map(lessonFromRow);
    },

    reviewsSince(timestamp: Date): number {
      const row = db
        .prepare("SELECT count(*) AS count FROM review_log WHERE reviewed_at >= ?")
        .get(timestamp.toISOString()) as unknown as { count: number };
      return row.count;
    },

    reschedule(changes: readonly Reschedule[]): void {
      const updatedAt = new Date().toISOString();
      const move = db.prepare("UPDATE lessons SET next_review_at = ?, updated_at = ? WHERE id = ?");
      inTransaction(() => {
        for (const change of changes) move.run(change.nextReviewAt, updatedAt, change.id);
      });
    },

    updateReview(id: string, questions: ReviewQuestion[], understanding: Understanding): Lesson {
      const current = this.get(id);
      if (!current) throw new Error(`Lesson not found: ${id}`);

      const count = current.reviewCount + 1;
      const updatedAt = new Date();
      const schedule = nextReviewSchedule(understanding, current.ease, current.lastIntervalDays);
      const nextReviewAt = addDays(updatedAt, schedule.intervalDays);

      inTransaction(() => {
        db.prepare(
          "UPDATE lessons SET review_questions=?, understanding=?, updated_at=?, next_review_at=?, review_count=?, ease=?, last_interval_days=? WHERE id=?",
        ).run(
          JSON.stringify(questions),
          understanding,
          updatedAt.toISOString(),
          nextReviewAt.toISOString(),
          count,
          schedule.ease,
          schedule.lastIntervalDays,
          id,
        );
        db.prepare("INSERT INTO review_log (lesson_id, reviewed_at) VALUES (?, ?)").run(
          id,
          updatedAt.toISOString(),
        );
      });

      return lessonFromRow(
        db.prepare("SELECT * FROM lessons WHERE id = ?").get(id) as unknown as LessonRow,
      );
    },

    update(id: string, partial: Partial<LessonInput>): Lesson {
      if (!db.prepare("SELECT id FROM lessons WHERE id = ?").get(id)) {
        throw new Error(`Lesson not found: ${id}`);
      }

      const { sets, params } = lessonUpdate(partial);

      db.prepare(`UPDATE lessons SET ${sets.join(", ")} WHERE id = ?`).run(...params, id);
      return lessonFromRow(
        db.prepare("SELECT * FROM lessons WHERE id = ?").get(id) as unknown as LessonRow,
      );
    },

    delete(id: string): boolean {
      if (!db.prepare("SELECT id FROM lessons WHERE id = ?").get(id)) return false;
      inTransaction(() => {
        recordTombstone.run(id, new Date().toISOString());
        db.prepare("DELETE FROM lessons WHERE id = ?").run(id);
      });
      return true;
    },

    reset(): void {
      inTransaction(() => {
        db.prepare(
          "INSERT OR REPLACE INTO lesson_tombstones (lesson_id, deleted_at) SELECT id, ? FROM lessons",
        ).run(new Date().toISOString());
        db.exec("DELETE FROM lessons");
        db.exec("DELETE FROM review_log");
      });
    },

    deleteFromRemote(id: string): void {
      inTransaction(() => {
        db.prepare("DELETE FROM lessons WHERE id = ?").run(id);
        db.prepare("DELETE FROM lesson_tombstones WHERE lesson_id = ?").run(id);
      });
    },

    tombstones(): Tombstone[] {
      return db
        .prepare(
          "SELECT lesson_id AS lessonId, deleted_at AS deletedAt FROM lesson_tombstones ORDER BY deleted_at",
        )
        .all() as unknown as Tombstone[];
    },

    clearTombstones(tombstones: Tombstone[]): void {
      const clear = db.prepare(
        "DELETE FROM lesson_tombstones WHERE lesson_id = ? AND deleted_at = ?",
      );
      inTransaction(() => {
        for (const tombstone of tombstones) clear.run(tombstone.lessonId, tombstone.deletedAt);
      });
    },

    supersede(oldId: string, newId: string, reason?: string): { old: Lesson; new: Lesson } {
      if (!db.prepare("SELECT id FROM lessons WHERE id = ?").get(oldId))
        throw new Error(`Lesson not found: ${oldId}`);
      if (!db.prepare("SELECT id FROM lessons WHERE id = ?").get(newId))
        throw new Error(`Lesson not found: ${newId}`);

      const updatedAt = new Date().toISOString();
      db.prepare(
        "UPDATE lessons SET status='superseded', superseded_by=?, supersede_reason=?, updated_at=? WHERE id=?",
      ).run(newId, reason ?? null, updatedAt, oldId);
      db.prepare(
        "UPDATE lessons SET supersedes=?, supersede_reason=?, updated_at=? WHERE id=?",
      ).run(oldId, reason ?? null, updatedAt, newId);

      return {
        old: lessonFromRow(
          db.prepare("SELECT * FROM lessons WHERE id = ?").get(oldId) as unknown as LessonRow,
        ),
        new: lessonFromRow(
          db.prepare("SELECT * FROM lessons WHERE id = ?").get(newId) as unknown as LessonRow,
        ),
      };
    },

    conceptStats(exclude?: (lesson: Lesson) => boolean): ConceptStat[] {
      const counts = new Map<string, number>();
      for (const lesson of this.list(Number.MAX_SAFE_INTEGER)) {
        if (lesson.status === "superseded" || exclude?.(lesson)) continue;
        for (const concept of lesson.concepts) {
          counts.set(concept, (counts.get(concept) ?? 0) + 1);
        }
      }
      return [...counts.entries()]
        .map(([name, count]) => ({ name, count }))
        .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
    },

    mistakeStats(exclude?: (lesson: Lesson) => boolean): MistakeStat[] {
      const counts = new Map<string, number>();
      for (const lesson of this.list(Number.MAX_SAFE_INTEGER)) {
        if (lesson.status === "superseded" || exclude?.(lesson)) continue;
        counts.set(lesson.mistake, (counts.get(lesson.mistake) ?? 0) + 1);
      }
      return [...counts.entries()]
        .map(([mistake, count]) => ({ mistake, count }))
        .sort((a, b) => b.count - a.count || a.mistake.localeCompare(b.mistake));
    },

    close(): void {
      db.close();
    },
  };
}

function rollbackKeepingError(db: DatabaseSync, error: unknown): never {
  try {
    db.exec("ROLLBACK");
  } catch {
    // SQLite may already have rolled back (e.g. a failed COMMIT); the original error matters.
  }
  throw error;
}
