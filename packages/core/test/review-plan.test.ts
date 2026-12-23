import assert from "node:assert/strict";
import test from "node:test";
import { buildDashboardData } from "../src/dashboard-data.js";
import { earlierRepeats, formatRepeatNotice, patternKey, repeatsByLesson } from "../src/repeats.js";
import { planBacklogSpread, remainingToday, startOfLocalDay } from "../src/review-plan.js";
import type { Lesson } from "../src/types.js";

function lesson(id: string, overrides: Partial<Lesson> = {}): Lesson {
  return {
    id,
    createdAt: "2026-06-01T00:00:00.000Z",
    updatedAt: "2026-06-01T00:00:00.000Z",
    tool: "codex",
    projectPath: "/project",
    title: `Lesson ${id}`,
    originalPrompt: "",
    problem: "p",
    mistake: "m",
    rootCause: "r",
    fixSummary: "f",
    concepts: [],
    filesChanged: [],
    reviewQuestions: [],
    understanding: "unknown",
    nextReviewAt: "2026-06-02T00:00:00.000Z",
    reviewCount: 0,
    ease: 2.5,
    lastIntervalDays: null,
    tags: [],
    status: "active",
    ...overrides,
  };
}

const NOW = new Date(2026, 11, 23, 15, 30);

function overdue(count: number): Lesson[] {
  return Array.from({ length: count }, (_, index) =>
    lesson(`l${String(index).padStart(3, "0")}`, {
      nextReviewAt: new Date(2026, 5, 1 + index).toISOString(),
    }),
  );
}

test("the remaining daily share never goes below zero", () => {
  assert.equal(remainingToday(20, 5), 15);
  assert.equal(remainingToday(20, 25), 0);
});

test("spreading keeps today's share due and moves the rest to later days, oldest first", () => {
  const { changes, days } = planBacklogSpread(overdue(25), 10, 4, NOW);

  assert.equal(changes.length, 19);
  assert.equal(days, 2);
  assert.equal(changes[0].id, "l006");
  const tomorrow = startOfLocalDay(new Date(2026, 11, 24)).toISOString();
  const dayAfter = startOfLocalDay(new Date(2026, 11, 25)).toISOString();
  assert.deepEqual(
    changes.map((change) => change.nextReviewAt),
    [...Array(10).fill(tomorrow), ...Array(9).fill(dayAfter)],
  );
});

test("spreading moves everything off today once the daily limit is used up", () => {
  const { changes, days } = planBacklogSpread(overdue(3), 10, 12, NOW);
  assert.equal(changes.length, 3);
  assert.equal(days, 1);
});

test("spreading changes nothing when today's share covers the backlog", () => {
  assert.deepEqual(planBacklogSpread(overdue(5), 10, 0, NOW), { changes: [], days: 0 });
});

test("mistake patterns match regardless of case, punctuation and plurals", () => {
  assert.equal(patternKey("Stale closures"), patternKey("stale-closure"));
  assert.equal(patternKey("Missing await"), "missing await");
  assert.equal(patternKey("Class access"), "class access");
  assert.equal(patternKey(undefined), "");
});

test("a lesson repeats earlier active lessons with the same pattern, oldest first", () => {
  const first = lesson("a", { mistakePattern: "Stale closure", createdAt: "2026-01-01T00:00:00Z" });
  const second = lesson("b", {
    mistakePattern: "stale closures",
    createdAt: "2026-02-01T00:00:00Z",
  });
  const superseded = lesson("c", {
    mistakePattern: "Stale closure",
    createdAt: "2026-02-15T00:00:00Z",
    status: "superseded",
  });
  const other = lesson("d", { mistakePattern: "Missing await", createdAt: "2026-01-15T00:00:00Z" });
  const latest = lesson("e", {
    mistakePattern: "Stale Closure",
    createdAt: "2026-03-01T00:00:00Z",
  });
  const all = [latest, other, superseded, second, first];

  assert.deepEqual(
    earlierRepeats(latest, all).map((found) => found.id),
    ["a", "b"],
  );
  assert.deepEqual(earlierRepeats(first, all), []);
  assert.deepEqual(Object.fromEntries(repeatsByLesson(all)), { b: ["a"], e: ["a", "b"] });
});

test("lessons without a mistake pattern never count as repeats", () => {
  const a = lesson("a", { createdAt: "2026-01-01T00:00:00Z" });
  const b = lesson("b", { createdAt: "2026-02-01T00:00:00Z" });
  assert.equal(repeatsByLesson([a, b]).size, 0);
});

test("dashboard data marks repeats and reports the daily review share", () => {
  const a = lesson("a", { mistakePattern: "Off-by-one", createdAt: "2026-01-01T00:00:00Z" });
  const b = lesson("b", { mistakePattern: "off by one", createdAt: "2026-02-01T00:00:00Z" });
  const data = buildDashboardData([a, b], [a, b], [a], [], NOW, {
    reviewedToday: 7,
    dailyLimit: 5,
  });

  assert.deepEqual(
    data.lessons.map((view) => view.repeatOf),
    [[], ["a"]],
  );
  assert.deepEqual(data.review, { reviewedToday: 7, dailyLimit: 5, remainingToday: 0 });
});

test("lessons whose pattern was guessed by the old Git autofill are left out of repeats", () => {
  const guessed = (id: string, createdAt: string) =>
    lesson(id, { mistakePattern: "Hydration timing", concepts: ["Hydration", "SSR"], createdAt });
  const real = lesson("real", {
    mistakePattern: "Hydration timing",
    concepts: ["Hydration", "localStorage"],
    createdAt: "2026-03-01T00:00:00Z",
  });
  const all = [guessed("g1", "2026-01-01T00:00:00Z"), guessed("g2", "2026-02-01T00:00:00Z"), real];

  assert.equal(repeatsByLesson(all).size, 0);
  assert.deepEqual(earlierRepeats(real, all), []);
});

test("the repeat notice names the newest earlier lessons and counts the rest", () => {
  const repeats = ["a", "b", "c", "d", "e"].map((id) => lesson(id));
  assert.deepEqual(formatRepeatNotice("Missing cleanup", repeats), [
    'Repeat: the mistake pattern "Missing cleanup" appeared in 5 earlier lesson(s). They are due for review again now:',
    "- Lesson c (c)",
    "- Lesson d (d)",
    "- Lesson e (e)",
    "- and 2 more",
  ]);
});
