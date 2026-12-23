import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { LESSON_SUMMARY, makeDataDirectory, runCli } from "./helpers/cli.js";

const DAY_MS = 24 * 60 * 60 * 1000;

async function saveSummary(
  directory: string,
  overrides: Record<string, unknown> = {},
): Promise<{ id: string; stdout: string }> {
  const file = path.join(directory, `lesson-${Math.random().toString(36).slice(2)}.json`);
  fs.writeFileSync(file, JSON.stringify({ ...LESSON_SUMMARY, ...overrides }), "utf8");
  const result = await runCli(["save-from-summary", "--file", file], directory);
  assert.equal(result.code, 0, result.stderr);
  const id = result.stdout.match(/Saved lesson ([\da-f-]{36}):/)?.[1];
  assert.ok(id, `expected a saved lesson id in: ${result.stdout}`);
  return { id, stdout: result.stdout };
}

function readConfigFile(directory: string): Record<string, unknown> {
  return JSON.parse(fs.readFileSync(path.join(directory, "config.json"), "utf8"));
}

test("settings --daily-limit saves the limit and rejects values outside 1-500", async () => {
  const directory = makeDataDirectory();

  const saved = await runCli(["settings", "--daily-limit", "7"], directory);
  assert.equal(saved.code, 0, saved.stderr);
  assert.match(saved.stdout, /Daily review limit set to 7 lessons\./);
  assert.equal(readConfigFile(directory).dailyReviewLimit, 7);

  const rejected = await runCli(["settings", "--daily-limit", "0"], directory);
  assert.equal(rejected.code, 1);
  assert.match(rejected.stderr, /whole number from 1 to 500/);
  assert.equal(readConfigFile(directory).dailyReviewLimit, 7);
});

test("review --spread keeps today's share due and reports how far the rest moved", async () => {
  const directory = makeDataDirectory();
  await runCli(["settings", "--daily-limit", "2"], directory);
  const overdue = new Date(Date.now() - 3 * DAY_MS).toISOString();
  for (let index = 0; index < 5; index += 1) {
    await saveSummary(directory, { title: `Overdue lesson ${index}`, nextReviewAt: overdue });
  }

  const spread = await runCli(["review", "--spread"], directory);
  assert.equal(spread.code, 0, spread.stderr);
  assert.match(spread.stdout, /Moved 3 lesson\(s\) over the next 2 day\(s\), 2 a day\./);

  const status = await runCli(["status"], directory);
  assert.match(status.stdout, /\b2\b/);

  const again = await runCli(["review", "--spread"], directory);
  assert.match(again.stdout, /Nothing to spread/);
});

test("review refuses to run without an interactive terminal", async () => {
  const directory = makeDataDirectory();
  await saveSummary(directory, { nextReviewAt: new Date(Date.now() - DAY_MS).toISOString() });

  const result = await runCli(["review"], directory);
  assert.equal(result.code, 1);
  assert.match(result.stderr, /requires an interactive terminal/);
});

test("saving a lesson with a pattern seen before prints a repeat notice", async () => {
  const directory = makeDataDirectory();
  const first = await saveSummary(directory, {
    title: "First stale closure",
    mistakePattern: "Stale closure",
  });
  assert.doesNotMatch(first.stdout, /Repeat:/);

  const second = await saveSummary(directory, {
    title: "Second stale closure",
    mistakePattern: "stale closures",
  });
  assert.match(second.stdout, /Repeat: the mistake pattern "stale closures" appeared in 1/);
  assert.match(second.stdout, new RegExp(`First stale closure \\(${first.id}\\)`));
});

test("edit updates fields by id prefix and rejects unknown ids", async () => {
  const directory = makeDataDirectory();
  const { id } = await saveSummary(directory);

  const edited = await runCli(["edit", id.slice(0, 8), "--title", "Renamed lesson"], directory);
  assert.equal(edited.code, 0, edited.stderr);

  const list = await runCli(["list"], directory);
  assert.match(list.stdout, /Renamed lesson/);
  assert.doesNotMatch(list.stdout, /Golden pipeline lesson/);

  const missing = await runCli(["edit", "ffffffff", "--title", "Nope"], directory);
  assert.equal(missing.code, 1);
  assert.match(missing.stderr, /ffffffff/);
});

test("supersede hides the old lesson from list unless asked to include it", async () => {
  const directory = makeDataDirectory();
  const old = await saveSummary(directory, { title: "Old advice" });
  const replacement = await saveSummary(directory, { title: "Corrected advice" });

  const result = await runCli(
    ["supersede", old.id, replacement.id, "--reason", "The old fix was incomplete"],
    directory,
  );
  assert.equal(result.code, 0, result.stderr);

  const list = await runCli(["list"], directory);
  assert.match(list.stdout, /Corrected advice/);
  assert.doesNotMatch(list.stdout, /Old advice/);

  const all = await runCli(["list", "--include-superseded"], directory);
  assert.match(all.stdout, /Old advice/);
});

test("insights and stats summarise saved lessons", async () => {
  const directory = makeDataDirectory();
  await saveSummary(directory, { title: "Cleanup one", mistakePattern: "Missing cleanup" });
  await saveSummary(directory, { title: "Cleanup two", mistakePattern: "Missing cleanup" });

  const insights = await runCli(["insights", "--weekly"], directory);
  assert.equal(insights.code, 0, insights.stderr);
  assert.match(insights.stdout, /Missing cleanup/);

  const stats = await runCli(["stats"], directory);
  assert.equal(stats.code, 0, stats.stderr);
});
