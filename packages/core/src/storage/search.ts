import type { DatabaseSync } from "node:sqlite";
import type { Lesson } from "../types.js";
import { type LessonRow, lessonFromRow } from "./codec.js";

const SEARCH_COLUMNS = [
  "title",
  "problem",
  "root_cause",
  "fix_summary",
  "takeaway",
  "mistake_pattern",
  "concepts",
  "tags",
  "context",
  "concept_explanation",
  "how_to_spot",
  "related_pitfalls",
] as const;

const MEMORY_TEXT_COLUMNS = [
  "title",
  "mistake_pattern",
  "problem",
  "mistake",
  "root_cause",
  "fix_summary",
  "takeaway",
  "when_not_applicable",
  "concepts",
  "files_changed",
  "tags",
  "context",
  "concept_explanation",
  "how_to_spot",
  "related_pitfalls",
] as const;

const ftsPhrase = (text: string): string => `"${text.replace(/"/g, '""')}"`;
const containsPattern = (text: string): string => `%${text.replace(/[\\%_]/g, "\\$&")}%`;

function countOf(db: DatabaseSync, sql: string, ...args: Array<string | number>): number {
  const row = db.prepare(sql).get(...args) as unknown as { count: number };
  return row.count;
}

export function textCandidates(
  db: DatabaseSync,
  ftsEnabled: boolean,
  terms: string[],
  allReviewed: () => Lesson[],
): Lesson[] {
  if (!ftsEnabled || terms.length === 0 || terms.some((term) => term.length < 3)) {
    return allReviewed();
  }
  const match = terms.map(ftsPhrase).join(" OR ");
  const total = countOf(db, "SELECT count(*) AS count FROM lessons");
  const ftsCount = countOf(
    db,
    "SELECT count(*) AS count FROM lessons_fts WHERE lessons_fts MATCH ?",
    match,
  );
  if (ftsCount * 2 > total) {
    return allReviewed();
  }
  const likes: string[] = [];
  const patterns: string[] = [];
  for (const term of terms) {
    for (const column of MEMORY_TEXT_COLUMNS) {
      likes.push(`lower(${column}) LIKE ? ESCAPE '\\'`);
      patterns.push(containsPattern(term));
    }
  }
  return (
    db
      .prepare(
        `SELECT * FROM lessons
           WHERE rowid IN (SELECT rowid FROM lessons_fts WHERE lessons_fts MATCH ?)
             AND status = 'active' AND review_count > 0
             AND (${likes.join(" OR ")})`,
      )
      .all(match, ...patterns) as unknown as LessonRow[]
  ).map(lessonFromRow);
}

export function searchLessons(
  db: DatabaseSync,
  ftsEnabled: boolean,
  query: string,
  options: { includeSuperseded?: boolean },
): Lesson[] {
  const needle = query.toLowerCase();
  const pattern = containsPattern(needle);
  const patterns = Array<string>(SEARCH_COLUMNS.length).fill(pattern);
  const textWhere = SEARCH_COLUMNS.map((c) => `lower(${c}) LIKE ? ESCAPE '\\'`).join(" OR ");
  const statusFilter = options.includeSuperseded ? "" : " AND status != 'superseded'";

  if (ftsEnabled && needle.trim().length >= 3) {
    return (
      db
        .prepare(
          `SELECT * FROM lessons
             WHERE rowid IN (SELECT rowid FROM lessons_fts WHERE lessons_fts MATCH ?)
               AND (${textWhere})${statusFilter}
             ORDER BY created_at DESC`,
        )
        .all(ftsPhrase(needle), ...patterns) as unknown as LessonRow[]
    ).map(lessonFromRow);
  }

  const sql = options.includeSuperseded
    ? `SELECT * FROM lessons WHERE (${textWhere}) ORDER BY created_at DESC`
    : `SELECT * FROM lessons WHERE (${textWhere}) AND status != 'superseded' ORDER BY created_at DESC`;
  return (db.prepare(sql).all(...patterns) as unknown as LessonRow[]).map(lessonFromRow);
}
