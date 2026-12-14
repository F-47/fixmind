import { execFileSync } from "node:child_process";

export interface GitContext {
  isRepo: boolean;
  filesChanged: string[];
  sourceDiff?: string;
  stat?: string;
}

// projectPath comes from the coding agent, so the repo's own config is untrusted:
// keep git from running its fsmonitor hook, external diff tools or textconv drivers.
const UNTRUSTED_REPO_CONFIG = ["-c", "core.fsmonitor=false"];
const SAFE_DIFF = ["diff", "--no-ext-diff", "--no-textconv"];

export function readGitContext(cwd = process.cwd()): GitContext {
  try {
    execFileSync("git", [...UNTRUSTED_REPO_CONFIG, "rev-parse", "--is-inside-work-tree"], {
      cwd,
      stdio: "ignore",
      timeout: 2_000,
    });
  } catch {
    return { isRepo: false, filesChanged: [] };
  }

  try {
    const files = runGit([...SAFE_DIFF, "--name-only"], cwd)
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean);
    return {
      isRepo: true,
      filesChanged: files,
      stat: runGit([...SAFE_DIFF, "--stat"], cwd).trim() || undefined,
      sourceDiff: runGit([...SAFE_DIFF, "--unified=3"], cwd).trim() || undefined,
    };
  } catch {
    return { isRepo: true, filesChanged: [] };
  }
}

function runGit(args: string[], cwd: string): string {
  return execFileSync("git", [...UNTRUSTED_REPO_CONFIG, ...args], {
    cwd,
    encoding: "utf8",
    maxBuffer: 2 * 1024 * 1024,
    timeout: 5_000,
  });
}
