import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const SOURCE_LIMIT = 400;
const TEST_LIMIT = 600;
const CODE_FILE = /\.(ts|tsx|mts|mjs|js|rs)$/;
const IGNORED = /(^|\/)(dist|node_modules)\/|\.d\.ts$/;
const TEST_FILE = /(^|\/)test\/|\.test\./;

const baselinePath = new URL("./file-length-baseline.json", import.meta.url);
const baseline = JSON.parse(fs.readFileSync(baselinePath, "utf8"));

const repositoryRoot = fileURLToPath(new URL("..", import.meta.url));
const trackedFiles = execFileSync("git", ["ls-files"], { cwd: repositoryRoot, encoding: "utf8" })
  .split("\n")
  .filter(
    (file) =>
      CODE_FILE.test(file) && !IGNORED.test(file) && fs.existsSync(path.join(repositoryRoot, file)),
  );

function lineCount(file) {
  return fs.readFileSync(path.join(repositoryRoot, file), "utf8").split("\n").length - 1;
}

const failures = [];
const notes = [];
for (const file of trackedFiles) {
  const lines = lineCount(file);
  const limit = TEST_FILE.test(file) ? TEST_LIMIT : SOURCE_LIMIT;
  const recorded = baseline[file];
  if (recorded === undefined) {
    if (lines > limit)
      failures.push(`${file}: ${lines} lines, limit is ${limit}. Split it by responsibility.`);
    continue;
  }
  if (lines > recorded) {
    failures.push(
      `${file}: grew to ${lines} lines; it is capped at ${recorded} until it is split.`,
    );
  } else if (lines <= limit) {
    notes.push(`${file} is now ${lines} lines, within the limit: remove it from the baseline.`);
  } else if (lines < recorded) {
    notes.push(`${file} shrank to ${lines} lines: lower its baseline from ${recorded}.`);
  }
}
for (const file of Object.keys(baseline)) {
  if (!trackedFiles.includes(file))
    notes.push(`${file} no longer exists: remove it from the baseline.`);
}

for (const note of notes) console.log(`note: ${note}`);
if (failures.length > 0) {
  for (const failure of failures) console.error(`error: ${failure}`);
  console.error(
    `\nSource files are limited to ${SOURCE_LIMIT} lines and test files to ${TEST_LIMIT}. See CONTRIBUTING.md.`,
  );
  process.exit(1);
}
console.log(`File length check passed (${trackedFiles.length} files).`);
