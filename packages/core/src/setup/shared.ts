import { execFileSync } from "node:child_process";
import os from "node:os";
import type { SetupScope } from "./types.js";

export function commandExists(command: string): boolean {
  try {
    execFileSync(process.platform === "win32" ? "where.exe" : "which", [command], {
      cwd: os.homedir(),
      stdio: "ignore",
    });
    return true;
  } catch {
    return false;
  }
}

export function runCommand(command: string, args: string[]): string {
  // On Windows, CLI tools installed via npm are typically `.cmd`/`.ps1` shims, which
  // Node refuses to spawn directly (EINVAL) unless `shell` is enabled.
  return execFileSync(command, args, {
    encoding: "utf8",
    // Stops cmd.exe from running a same-named program planted in the project folder.
    env: { ...process.env, NoDefaultCurrentDirectoryInExePath: "1" },
    stdio: ["ignore", "pipe", "pipe"],
    shell: process.platform === "win32",
  });
}

export function formatCommand(command: string, args: string[]): string {
  return [
    command,
    ...args.map((argument) => (argument.includes(" ") ? JSON.stringify(argument) : argument)),
  ].join(" ");
}

export function isMissingCommandError(error: unknown): boolean {
  if (error == null || typeof error !== "object") return false;
  if ("code" in error && (error as { code?: unknown }).code === "ENOENT") return true;
  // With `shell: true` on Windows, a missing command no longer surfaces as ENOENT;
  // cmd.exe instead exits non-zero and writes this message to stderr.
  const stderr = (error as { stderr?: unknown }).stderr;
  const stderrText = Buffer.isBuffer(stderr)
    ? stderr.toString("utf8")
    : typeof stderr === "string"
      ? stderr
      : "";
  return /is not recognized as an internal or external command/i.test(stderrText);
}

export function resolveScopeDirectory(
  homeDirectory: string,
  projectDirectory: string,
  scope: SetupScope,
): string {
  return scope === "project" ? projectDirectory : homeDirectory;
}
