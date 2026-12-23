import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { CANCEL_SYMBOL } from "@clack/prompts";
import { PromptCancelledError, unwrap } from "../src/cli-utils.js";
import { LESSON_SUMMARY, makeDataDirectory, runCli } from "./helpers/cli.js";

const GOLDEN_HELP_LINES = [
  "fixmind",
  "",
  "Commands:",
  "  fixmind setup [--client codex,claude,cursor,opencode,vscode,copilot,pi] [--scope user|project] [--capture-mode strict|balanced] [--dry-run] [--no-dashboard] [--starter-pack] [--session-start-hook]",
  "  fixmind settings [--capture-mode strict|balanced] [--daily-limit <1-500>]",
  "  fixmind memory [query] [--limit 5]",
  "  fixmind dashboard [--port 4317] [--no-open]",
  "  fixmind data status",
  "  fixmind data verify",
  "  fixmind data backup [--output <file>]",
  "  fixmind data restore <backup-file>",
  "  fixmind mcp",
  "  fixmind inject [--limit 5]",
  "  fixmind hooks <claude|cursor> [--scope user|project]",
  "  fixmind diagnose",
  "  fixmind diagnostics",
  "  fixmind insights [--weekly]",
  "  fixmind login [--url <supabase-url> --key <anon-key> --passphrase ...]  (opens browser for GitHub sign in)",
  "  fixmind login --password-login --email ... --password ... --passphrase ...  (email/password instead)",
  "  fixmind logout",
  "  fixmind sync push",
  "  fixmind sync pull",
  "  fixmind sync status",
  "  fixmind sync change-passphrase",
  "  fixmind sync reset [--yes | -y]",
  "  fixmind save [--title ... --problem ... --mistake ... --root-cause ...]  (interactive template picker; Git autofill from the current diff)",
  "  fixmind save-from-summary [--file lesson.json] < lesson.json",
  "  fixmind list [--limit 20] [--include-superseded]",
  "  fixmind search <query> [--include-superseded]",
  "  fixmind review [--all]",
  "  fixmind review --spread  (spread overdue lessons over the coming days)",
  "  fixmind stats",
  "  fixmind status",
  "  fixmind edit <id> [--title ... --problem ... ...]",
  "  fixmind delete <id> [--yes | -y]",
  '  fixmind supersede <oldId> <newId> [--reason "..."]',
  "  fixmind export [--format json|md|anki] [--output <file>] [--id <id>]",
  "",
  "Options:",
  "  -v, --version  Show the installed CLI version.",
  "  -h, --help     Show this help text.",
  "",
  "Save options:",
  "  --title --original-prompt --problem --mistake --root-cause --fix-summary",
  "  --context --concept-explanation --how-to-spot --related-pitfalls",
  "  --takeaway --mistake-pattern --when-not-applicable --concepts --files-changed",
  "  --code-example --bad-code-example --good-code-example --code-explanation",
  "  --practice-task --review-question --expected-answer --tool --understanding --tags",
  "",
  "Edit accepts the same field options as save (without --review-question,",
  "--expected-answer, --original-prompt, or --tool). <id> may be the full",
  "lesson id or any unique prefix shown by `fixmind list`.",
  "",
  "Delete requires --yes (or -y) when run outside an interactive terminal.",
  "",
  "Supersede marks <oldId> as superseded by <newId> (linked, never deleted).",
  "Superseded lessons are hidden from `list`/`search` and review by default;",
  "pass --include-superseded to see them. <oldId>/<newId> accept id prefixes.",
  "",
  "Aliases:",
  "  fixmind save-manual -> fixmind save",
  "  fixmind save-ai-summary -> fixmind save-from-summary",
];

const GOLDEN_HELP = `${GOLDEN_HELP_LINES.join("\n")}\n`;

function readPackageVersion(): string {
  const packageJsonUrl = new URL("../../package.json", import.meta.url);
  const parsed = JSON.parse(fs.readFileSync(packageJsonUrl, "utf8")) as { version?: string };
  return parsed.version ?? "unknown";
}

test("--help prints the golden help text", async () => {
  const directory = makeDataDirectory();
  const result = await runCli(["--help"], directory);
  assert.equal(result.code, 0);
  assert.equal(result.stdout, GOLDEN_HELP);
});

test("no arguments prints the same help text", async () => {
  const directory = makeDataDirectory();
  const result = await runCli([], directory);
  assert.equal(result.code, 0);
  assert.equal(result.stdout, GOLDEN_HELP);
});

test("--version prints the installed package version", async () => {
  const directory = makeDataDirectory();
  const result = await runCli(["--version"], directory);
  assert.equal(result.code, 0);
  assert.equal(result.stdout, `${readPackageVersion()}\n`);
});

test("unknown command exits 1 with guidance", async () => {
  const directory = makeDataDirectory();
  const result = await runCli(["bogus"], directory);
  assert.equal(result.code, 1);
  assert.match(result.stderr, /Unknown command: bogus\. Run fixmind --help for usage\./);
});

test("read-only commands work against an empty store", async () => {
  const directory = makeDataDirectory();

  const list = await runCli(["list"], directory);
  assert.equal(list.code, 0);
  assert.equal(list.stdout, "No lessons found.\n");

  const status = await runCli(["status"], directory);
  assert.equal(status.code, 0);
  assert.equal(status.stdout, "Fixmind: no lessons due for review.\n");

  const stats = await runCli(["stats"], directory);
  assert.equal(stats.code, 0);
  assert.match(stats.stdout, /Repeated concepts/);
  assert.match(stats.stdout, /Repeated mistakes/);
  assert.match(stats.stdout, /No data yet\./);

  const diagnose = await runCli(["diagnose"], directory);
  assert.equal(diagnose.code, 0);
  assert.ok(diagnose.stdout.trim().length > 0);

  const review = await runCli(["review"], directory);
  assert.equal(review.code, 1);
  assert.match(review.stderr, /The review command requires an interactive terminal\./);

  const search = await runCli(["search"], directory);
  assert.equal(search.code, 1);
  assert.match(search.stderr, /Usage: fixmind search <query>/);
});

test("save-from-summary, list, search, export, and delete flow", async () => {
  const directory = makeDataDirectory();
  const lessonPath = path.join(directory, "lesson.json");
  fs.writeFileSync(lessonPath, JSON.stringify(LESSON_SUMMARY), "utf8");

  const save = await runCli(["save-from-summary", "--file", lessonPath], directory);
  assert.equal(save.code, 0, save.stderr);
  const lessonId = save.stdout.match(/Saved lesson ([\da-f-]{36}):/)?.[1];
  assert.ok(lessonId, `expected a saved lesson id in: ${save.stdout}`);

  const list = await runCli(["list"], directory);
  assert.equal(list.code, 0);
  assert.match(list.stdout, /Golden pipeline lesson/);

  const search = await runCli(["search", "pipeline"], directory);
  assert.equal(search.code, 0);
  assert.match(search.stdout, /Golden pipeline lesson/);

  const exported = await runCli(["export", "--format", "md"], directory);
  assert.equal(exported.code, 0);
  assert.match(exported.stdout, /# Golden pipeline lesson/);
  assert.match(exported.stdout, /## Problem/);

  const deleted = await runCli(["delete", lessonId, "--yes"], directory);
  assert.equal(deleted.code, 0);
  assert.match(deleted.stdout, new RegExp(`Deleted lesson ${lessonId}: Golden pipeline lesson`));

  const emptyList = await runCli(["list"], directory);
  assert.equal(emptyList.code, 0);
  assert.equal(emptyList.stdout, "No lessons found.\n");
});

test("save-from-summary rejects invalid JSON", async () => {
  const directory = makeDataDirectory();
  const lessonPath = path.join(directory, "lesson.json");
  fs.writeFileSync(lessonPath, "{not json", "utf8");

  const result = await runCli(["save-from-summary", "--file", lessonPath], directory);
  assert.equal(result.code, 1);
  assert.match(result.stderr, /Invalid JSON:/);
});

test("delete without an id exits 1 with usage", async () => {
  const directory = makeDataDirectory();
  const result = await runCli(["delete"], directory);
  assert.equal(result.code, 1);
  assert.match(result.stderr, /Usage: fixmind delete <id> \[--yes\]/);
});

test("a cancelled prompt throws instead of exiting, so the CLI can still push", () => {
  assert.throws(() => unwrap(CANCEL_SYMBOL), PromptCancelledError);
  assert.equal(unwrap("answer"), "answer");
});
