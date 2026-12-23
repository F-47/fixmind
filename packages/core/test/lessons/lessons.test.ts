import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import {
  createLessons,
  LessonRejectedError,
  type Lessons,
  MAX_FIELD_LENGTH,
  pushOnFlush,
} from "../../src/lessons/index.js";
import { installStarterLessons, starterLessonCount } from "../../src/starter-lessons/index.js";
import { createLessonStore, type LessonStore } from "../../src/storage/index.js";
import type { LessonInput } from "../../src/types.js";
import { lessonQualityCases } from "../fixtures/lesson-quality-cases.js";

function fixture(verdict: "pass" | "reject"): LessonInput {
  const found = lessonQualityCases.find((qualityCase) => qualityCase.expect === verdict);
  if (!found) throw new Error(`No ${verdict} fixture`);
  return structuredClone(found.input);
}

function withLessons(run: (lessons: Lessons, store: LessonStore, changes: () => number) => void) {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), "fixmind-lessons-"));
  const store = createLessonStore(path.join(directory, "test.db"));
  let changeCount = 0;
  const lessons = createLessons({ store, onChange: () => changeCount++ });
  try {
    run(lessons, store, () => changeCount);
  } finally {
    store.close();
    fs.rmSync(directory, { recursive: true, force: true });
  }
}

test("agent sources reject a lesson that fails the quality gate", () => {
  for (const source of ["mcp", "summary"] as const) {
    withLessons((lessons, store, changes) => {
      assert.throws(() => lessons.save(fixture("reject"), source), LessonRejectedError);
      assert.equal(store.list().length, 0);
      assert.equal(changes(), 0);
    });
  }
});

test("manual CLI and starter sources keep a weak lesson and report its quality", () => {
  for (const source of ["cli", "starter"] as const) {
    withLessons((lessons, store, changes) => {
      const { quality } = lessons.save(fixture("reject"), source);
      assert.ok(quality.errors.length > 0);
      assert.equal(store.list().length, 1);
      assert.equal(changes(), 1);
    });
  }
});

test("every source still rejects a structurally invalid lesson", () => {
  withLessons((lessons, store) => {
    assert.throws(() => lessons.save({ title: "missing everything" }, "starter"), /Invalid lesson/);
    assert.equal(store.list().length, 0);
  });
});

test("saving a replacement supersedes the earlier lesson", () => {
  withLessons((lessons, store) => {
    const { lesson: old } = lessons.save(fixture("pass"), "mcp");
    const { lesson: replacement } = lessons.save(
      { ...fixture("pass"), supersedesLessonId: old.id, supersedeReason: "clearer" },
      "mcp",
    );
    assert.equal(replacement.supersedes, old.id);
    assert.equal(store.get(old.id)?.status, "superseded");
  });
});

test("edits run the same validation as saves", () => {
  withLessons((lessons, store, changes) => {
    const { lesson } = lessons.save(fixture("pass"), "mcp");
    assert.throws(() => lessons.edit(lesson.id, { takeaway: "" }), /takeaway is required/);
    assert.equal(changes(), 1);

    const edited = lessons.edit(lesson.id, { title: "  Sharper title  ", takeaway: undefined });
    assert.equal(edited.title, "Sharper title");
    assert.equal(edited.takeaway, store.get(lesson.id)?.takeaway);
    assert.equal(changes(), 2);
  });
});

test("reviews turn answers into the stored questions", () => {
  withLessons((lessons, store, changes) => {
    const { lesson } = lessons.save(
      {
        ...fixture("pass"),
        reviewQuestions: [
          { question: "First?", expectedAnswer: "One." },
          { question: "Second?", expectedAnswer: "Two." },
        ],
      },
      "mcp",
    );
    const [first, second] = lesson.reviewQuestions;
    const reviewed = lessons.review(
      lesson.id,
      { [first.id]: "  one  ", [second.id]: " " },
      "partial",
    );

    assert.deepEqual(
      reviewed.reviewQuestions.map(({ userAnswer, status }) => ({ userAnswer, status })),
      [
        { userAnswer: "one", status: "answered" },
        { userAnswer: undefined, status: "skipped" },
      ],
    );
    assert.equal(store.get(lesson.id)?.reviewCount, 1);
    assert.equal(changes(), 2);
  });
});

test("delete reports a change only when a lesson was removed", () => {
  withLessons((lessons, store, changes) => {
    const { lesson } = lessons.save(fixture("pass"), "mcp");
    assert.equal(lessons.delete("no-such-lesson"), false);
    assert.equal(changes(), 1);
    assert.equal(lessons.delete(lesson.id), true);
    assert.equal(store.get(lesson.id), undefined);
    assert.equal(changes(), 2);
  });
});

test("reset removes every lesson and reports one change", () => {
  withLessons((lessons, store, changes) => {
    lessons.save(fixture("pass"), "mcp");
    lessons.save(fixture("pass"), "mcp");
    lessons.reset();
    assert.equal(store.list().length, 0);
    assert.equal(changes(), 3);
  });
});

test("a failed supersede rolls back the new lesson too", () => {
  withLessons((lessons, store, changes) => {
    const { lesson: old } = lessons.save(fixture("pass"), "mcp");
    store.supersede = () => {
      throw new Error("disk full");
    };
    assert.throws(
      () => lessons.save({ ...fixture("pass"), supersedesLessonId: old.id }, "mcp"),
      /disk full/,
    );
    assert.deepEqual(
      store.list().map((lesson) => lesson.id),
      [old.id],
    );
    assert.equal(store.get(old.id)?.status, "active");
    assert.equal(changes(), 1);
  });
});

test("edits reject a blank required field and keep omitted fields", () => {
  withLessons((lessons, store) => {
    const { lesson } = lessons.save(fixture("pass"), "mcp");
    assert.throws(() => lessons.edit(lesson.id, { title: "   " }), /title is required/);
    assert.equal(store.get(lesson.id)?.title, lesson.title);

    const edited = lessons.edit(lesson.id, { problem: "A sharper problem statement." });
    assert.equal(edited.problem, "A sharper problem statement.");
    assert.equal(edited.mistake, lesson.mistake);
    assert.deepEqual(edited.concepts, lesson.concepts);
    assert.deepEqual(edited.reviewQuestions, lesson.reviewQuestions);
  });
});

test("installing starter lessons from the CLI pushes once at flush", async () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), "fixmind-lessons-"));
  const store = createLessonStore(path.join(directory, "test.db"));
  let pushes = 0;
  const push = pushOnFlush(store, async () => {
    pushes++;
  });
  try {
    const result = installStarterLessons(store, createLessons({ store, onChange: push.onChange }));
    assert.equal(result.installed, starterLessonCount());
    assert.equal(pushes, 0);
    await push.flush();
    assert.equal(pushes, 1);
    await push.flush();
    assert.equal(pushes, 1);
  } finally {
    store.close();
    fs.rmSync(directory, { recursive: true, force: true });
  }
});

test("a CLI command that writes nothing does not push", async () => {
  let pushes = 0;
  const push = pushOnFlush({} as LessonStore, async () => {
    pushes++;
  });
  await push.flush();
  assert.equal(pushes, 0);
});

test("an edit can clear optional sections, including the article sections", () => {
  withLessons((lessons) => {
    const { lesson } = lessons.save(
      { ...fixture("pass"), practiceTask: "Try it on a second component." },
      "mcp",
    );
    assert.ok(lesson.context && lesson.conceptExplanation && lesson.howToSpot);

    const edited = lessons.edit(lesson.id, {
      context: "",
      conceptExplanation: "  ",
      howToSpot: "",
      relatedPitfalls: "",
      practiceTask: "",
    });
    assert.equal(edited.context, undefined);
    assert.equal(edited.conceptExplanation, undefined);
    assert.equal(edited.howToSpot, undefined);
    assert.equal(edited.relatedPitfalls, undefined);
    assert.equal(edited.practiceTask, undefined);
    assert.equal(edited.title, lesson.title);
  });
});

test("length and line-break rules apply only to the fields being edited", () => {
  withLessons((lessons, store) => {
    const legacy = store.save({
      ...fixture("pass"),
      context: "x".repeat(MAX_FIELD_LENGTH.context + 1),
      codeExample: String.raw`const a = 1;\nconst b = 2;\n`,
    });

    const retitled = lessons.edit(legacy.id, { title: "Clearer title" });
    assert.equal(retitled.title, "Clearer title");

    assert.throws(
      () => lessons.edit(legacy.id, { howToSpot: "y".repeat(MAX_FIELD_LENGTH.howToSpot + 1) }),
      /howToSpot must be at most/,
    );
    assert.throws(
      () => lessons.edit(legacy.id, { badCodeExample: String.raw`let x = 1;\nlet y = 2;\n` }),
      /literal/,
    );
  });
});

test("an edit is rejected while an untouched required field is empty", () => {
  withLessons((lessons, store) => {
    const legacy = store.save({
      ...fixture("pass"),
      takeaway: undefined,
    } as unknown as LessonInput);

    assert.throws(() => lessons.edit(legacy.id, { title: "New title" }), /takeaway is required/);
    const fixed = lessons.edit(legacy.id, { takeaway: "Read storage after mount." });
    assert.equal(fixed.takeaway, "Read storage after mount.");
  });
});

test("saving a repeat returns the earlier lessons and makes them due again", () => {
  withLessons((lessons, store) => {
    const later = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString();
    const first = lessons.save(
      { ...fixture("pass"), mistakePattern: "Stale closure", nextReviewAt: later },
      "cli",
    ).lesson;
    const unrelated = lessons.save(
      { ...fixture("pass"), mistakePattern: "Missing await", nextReviewAt: later },
      "cli",
    ).lesson;

    const { repeats } = lessons.save(
      { ...fixture("pass"), mistakePattern: "stale closures" },
      "cli",
    );

    assert.deepEqual(
      repeats.map((earlier) => earlier.id),
      [first.id],
    );
    assert.ok(Date.parse(store.get(first.id)?.nextReviewAt ?? "") <= Date.now());
    assert.equal(store.get(unrelated.id)?.nextReviewAt, later);
  });
});

test("starter lessons never trigger repeat handling", () => {
  withLessons((lessons) => {
    lessons.save({ ...fixture("pass"), mistakePattern: "Stale closure" }, "cli");
    const { repeats } = lessons.save(
      { ...fixture("pass"), mistakePattern: "Stale closure" },
      "starter",
    );
    assert.deepEqual(repeats, []);
  });
});

test("spreading the backlog counts today's reviews and reschedules the rest", () => {
  withLessons((lessons, store, changes) => {
    const past = new Date(Date.now() - 10 * 24 * 60 * 60 * 1000).toISOString();
    for (let index = 0; index < 6; index += 1) {
      lessons.save({ ...fixture("pass"), title: `Overdue ${index}`, nextReviewAt: past }, "cli");
    }
    const [reviewed] = store.due();
    lessons.review(reviewed.id, {}, "understood");
    assert.equal(store.reviewsSince(new Date(Date.now() - 60_000)), 1);

    const before = changes();
    const spread = lessons.spreadBacklog(3);

    assert.equal(spread.changes.length, 3);
    assert.equal(spread.days, 1);
    assert.equal(store.due().length, 2);
    assert.equal(changes(), before + 1);
    assert.deepEqual(lessons.spreadBacklog(3), { changes: [], days: 0 });
  });
});

test("resetting lessons also clears the local review log", () => {
  withLessons((lessons, store) => {
    const { lesson } = lessons.save(fixture("pass"), "cli");
    lessons.review(lesson.id, {}, "partial");
    lessons.reset();
    assert.equal(store.reviewsSince(new Date(0)), 0);
  });
});
