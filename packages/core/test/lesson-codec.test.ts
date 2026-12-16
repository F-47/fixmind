import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import { LESSON_COLUMNS } from "../src/storage/codec.js";
import { createLessonStore, hasLessonShape, toSyncPayload } from "../src/storage/index.js";
import type { Lesson, LessonInput } from "../src/types.js";

const FULL_INPUT: LessonInput = {
  tool: "claude",
  projectPath: "/work/app",
  title: "Await the body",
  originalPrompt: "Fix the profile page",
  problem: "Every field rendered as undefined.",
  mistake: "Read fields from the Response object.",
  rootCause: "fetch resolves before the body is read.",
  fixSummary: "Await res.json() because the body streams in later.",
  context: "Loading a profile from an API.",
  conceptExplanation: "A response arrives as headers first and a body after.",
  howToSpot: "Status 200 but every field is undefined.",
  relatedPitfalls: "Reading the body twice.",
  takeaway: "Await the body, not just the response.",
  mistakePattern: "Async timing",
  whenNotApplicable: "When a client library already parses the body.",
  concepts: ["fetch", "async"],
  filesChanged: ["src/profile.ts"],
  codeExample: "const data = await res.json();",
  badCodeExample: "const name = res.name;",
  goodCodeExample: "const { name } = await res.json();",
  codeExplanation: "The body must be awaited separately.",
  practiceTask: "Fetch a list and render it.",
  reviewQuestions: [{ question: "Why is the field undefined?", expectedAnswer: "Unread body." }],
  understanding: "partial",
  nextReviewAt: "2026-12-10T00:00:00.000Z",
  tags: [{ name: "fetch", url: "https://developer.mozilla.org/docs/Web/API/Response/json" }],
};

function withStores(run: (paths: { first: string; second: string }) => void): void {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), "fixmind-codec-"));
  try {
    run({
      first: path.join(directory, "first.db"),
      second: path.join(directory, "second.db"),
    });
  } finally {
    fs.rmSync(directory, { recursive: true, force: true });
  }
}

function fullLesson(databasePath: string): Lesson {
  const store = createLessonStore(databasePath);
  try {
    const older = store.save({ ...FULL_INPUT, title: "Older lesson" });
    const lesson = store.save({
      ...FULL_INPUT,
      supersedesLessonId: older.id,
      supersedeReason: "Clearer",
    });
    store.updateReview(lesson.id, lesson.reviewQuestions, "understood");
    const reviewed = store.get(lesson.id);
    assert.ok(reviewed);
    return { ...reviewed, sourceDiff: "- res.name\n+ (await res.json()).name" };
  } finally {
    store.close();
  }
}

test("a lesson with every field set survives storage and sync unchanged", () => {
  withStores(({ first, second }) => {
    const lesson = fullLesson(first);
    const unset = Object.entries(lesson).filter(
      ([field, value]) => value === undefined && field !== "supersededBy",
    );
    assert.deepEqual(unset, []);

    const wire: unknown = JSON.parse(JSON.stringify(toSyncPayload(lesson)));
    assert.equal(hasLessonShape(wire), true);

    const other = createLessonStore(second);
    try {
      other.upsertFromRemote(wire as Lesson);
      assert.deepEqual(other.get(lesson.id), lesson);
    } finally {
      other.close();
    }
  });
});

test("the codec maps each column of the lessons table exactly once", () => {
  withStores(({ first }) => {
    createLessonStore(first).close();
    const db = new DatabaseSync(first);
    try {
      const tableColumns = (
        db.prepare("SELECT name FROM pragma_table_info('lessons')").all() as Array<{ name: string }>
      ).map(({ name }) => name);
      assert.equal(new Set(LESSON_COLUMNS).size, LESSON_COLUMNS.length);
      assert.deepEqual([...LESSON_COLUMNS].sort(), tableColumns.sort());
    } finally {
      db.close();
    }
  });
});

test("an edit reaches every editable column", () => {
  withStores(({ first }) => {
    const store = createLessonStore(first);
    try {
      const lesson = store.save(FULL_INPUT);
      const changes = {
        title: "New title",
        problem: "New problem",
        mistake: "New mistake",
        rootCause: "New root cause",
        fixSummary: "New fix summary",
        context: "New context",
        conceptExplanation: "New concept",
        howToSpot: "New spot",
        relatedPitfalls: "New pitfalls",
        takeaway: "New takeaway",
        mistakePattern: "New pattern",
        whenNotApplicable: "New exception",
        concepts: ["new concept"],
        filesChanged: ["src/new.ts"],
        codeExample: "new example",
        badCodeExample: "new bad",
        goodCodeExample: "new good",
        codeExplanation: "new explanation",
        practiceTask: "new task",
        tags: [{ name: "new tag" }],
        understanding: "understood",
      } satisfies Partial<LessonInput>;
      const edited = store.update(lesson.id, changes);
      for (const [field, value] of Object.entries(changes)) {
        assert.deepEqual(edited[field as keyof Lesson], value, field);
      }
    } finally {
      store.close();
    }
  });
});
