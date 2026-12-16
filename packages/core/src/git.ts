import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

export interface GitContext {
  isRepo: boolean;
  filesChanged: string[];
  sourceDiff?: string;
  stat?: string;
}

interface Repository {
  worktree: string;
  index: string;
  objects: string;
  objectFormat: string;
}

const DIFF = ["diff", "--no-ext-diff", "--no-textconv", "--ignore-submodules=dirty"];
const CHECKOUT_SETTINGS = "^core\\.(autocrlf|eol|filemode|symlinks|ignorecase)$";

export function readGitContext(cwd = process.cwd()): GitContext {
  let repository: Repository;
  try {
    repository = locateRepository(cwd);
  } catch {
    return { isRepo: false, filesChanged: [] };
  }

  const temporaryDirectory = fs.mkdtempSync(path.join(os.tmpdir(), "fixmind-git-"));
  try {
    const diff = isolatedDiff(repository, checkoutSettings(cwd), temporaryDirectory);
    return {
      isRepo: true,
      filesChanged: diff("--name-only")
        .split(/\r?\n/)
        .map((line) => line.trim())
        .filter(Boolean),
      stat: diff("--stat").trim() || undefined,
      sourceDiff: diff("--unified=3").trim() || undefined,
    };
  } catch {
    return { isRepo: true, filesChanged: [] };
  } finally {
    fs.rmSync(temporaryDirectory, { recursive: true, force: true, maxRetries: 3 });
  }
}

function locateRepository(cwd: string): Repository {
  const [worktree, index, objects, objectFormat] = runGit(
    [
      "rev-parse",
      "--show-toplevel",
      "--git-path",
      "index",
      "--git-path",
      "objects",
      "--show-object-format",
    ],
    cwd,
  ).split(/\r?\n/);
  return {
    worktree,
    index: path.resolve(cwd, index),
    objects: path.resolve(cwd, objects),
    objectFormat,
  };
}

function checkoutSettings(cwd: string): string[] {
  return runGit(["config", "--null", "--get-regexp", CHECKOUT_SETTINGS], cwd)
    .split("\0")
    .filter(Boolean)
    .flatMap((entry) => ["-c", entry.replace("\n", "=")]);
}

// projectPath comes from the coding agent, so the repo's own config and hooks are untrusted and
// can name commands to run. Diffing from an empty git directory means git never loads them.
function isolatedDiff(
  repository: Repository,
  settings: string[],
  temporaryDirectory: string,
): (format: string) => string {
  const env = {
    GIT_CONFIG_NOSYSTEM: "1",
    GIT_CONFIG_GLOBAL: path.join(temporaryDirectory, "no-global-config"),
  };
  const format = repository.objectFormat === "sha256" ? ["--object-format=sha256"] : [];
  runGit(["init", "--quiet", "--template=", ...format], temporaryDirectory, env);
  const gitDirectory = path.join(temporaryDirectory, ".git");
  fs.copyFileSync(repository.index, path.join(gitDirectory, "index"));

  return (outputFormat) =>
    runGit(
      [
        `--git-dir=${gitDirectory}`,
        `--work-tree=${repository.worktree}`,
        ...settings,
        ...DIFF,
        outputFormat,
      ],
      repository.worktree,
      { ...env, GIT_OBJECT_DIRECTORY: repository.objects },
    );
}

function runGit(args: string[], cwd: string, gitEnvironment: NodeJS.ProcessEnv = {}): string {
  const inherited = Object.entries(process.env).filter(([name]) => !/^GIT_/i.test(name));
  return execFileSync("git", ["-C", cwd, ...args], {
    // Windows looks for git.exe in the working directory first, so never start inside the repo.
    cwd: os.homedir(),
    env: { ...Object.fromEntries(inherited), ...gitEnvironment },
    encoding: "utf8",
    maxBuffer: 2 * 1024 * 1024,
    stdio: ["ignore", "pipe", "ignore"],
    timeout: 5_000,
  });
}
