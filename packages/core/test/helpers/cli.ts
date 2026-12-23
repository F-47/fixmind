import { execFile } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

export const LAUNCHER_PATH = fileURLToPath(new URL("../../src/launcher.js", import.meta.url));

export const LESSON_SUMMARY = {
  tool: "cli-test",
  title: "Golden pipeline lesson",
  problem: "The integration test could not find saved lessons after restarting the CLI.",
  mistake:
    "The test pointed each CLI invocation at a different temporary data directory, so no invocation ever saw another one's saved lesson.",
  rootCause:
    "The lesson store resolves its database location from the FIXMIND_DATA_DIR environment variable at process start, so sibling processes only share data when they receive the same value.",
  fixSummary:
    "The test creates one temporary directory and passes the same FIXMIND_DATA_DIR value to every spawned CLI invocation, so all commands read and write the same store.",
  takeaway:
    "Share one data directory across spawned CLI processes when a test relies on commands seeing each other's state.",
  mistakePattern: "Wrong fixture scope",
  whenNotApplicable:
    "Does not apply to tests that intentionally verify isolated per-invocation stores.",
  concepts: ["node:test", "CLI integration tests"],
  filesChanged: ["packages/core/test/cli.test.ts"],
  badCodeExample:
    'await runCli(["save-from-summary", "--file", lessonPath], makeDataDirectory());\nawait runCli(["list"], makeDataDirectory());',
  goodCodeExample:
    'const directory = makeDataDirectory();\nawait runCli(["save-from-summary", "--file", lessonPath], directory);\nawait runCli(["list"], directory);',
  codeExplanation:
    "The first version gives every invocation its own empty store, so list never sees the saved lesson. The second reuses one directory so both commands hit the same database.",
  practiceTask:
    "Write a two-command CLI test where the second command depends on state written by the first.",
  reviewQuestions: [
    {
      question:
        "A spawned-process CLI test saves a lesson in one invocation and finds nothing in the next. What environment detail most likely differs between the invocations?",
      expectedAnswer:
        "Each invocation received a different data directory, so each opened a different store; passing the same FIXMIND_DATA_DIR value makes both hit the same database.",
    },
    {
      question:
        "Why is an isolated temporary data directory still preferable to the default user directory in CLI tests, even when the invocations share it?",
      expectedAnswer:
        "A shared temp directory keeps the test deterministic and prevents it from reading or polluting the developer's real lesson history.",
    },
  ],
  understanding: "understood",
  tags: [{ name: "Node.js child_process", url: "https://nodejs.org/api/child_process.html" }],
};

export interface CliResult {
  code: number;
  stdout: string;
  stderr: string;
}

export async function runCli(args: string[], dataDirectory: string): Promise<CliResult> {
  try {
    const { stdout, stderr } = await execFileAsync(process.execPath, [LAUNCHER_PATH, ...args], {
      cwd: dataDirectory,
      env: { ...process.env, FIXMIND_DATA_DIR: dataDirectory },
      timeout: 30_000,
    });
    return { code: 0, stdout, stderr };
  } catch (error) {
    const failure = error as { code?: number; stdout?: string; stderr?: string };
    return {
      code: failure.code ?? 1,
      stdout: failure.stdout ?? "",
      stderr: failure.stderr ?? "",
    };
  }
}

export function makeDataDirectory(): string {
  return fs.mkdtempSync(path.join(os.tmpdir(), "fixmind-cli-"));
}
