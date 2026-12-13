import { stdin, stdout } from "node:process";
import { parseArgs as nodeParseArgs } from "node:util";
import {
  cancel,
  intro,
  isCancel,
  log,
  multiselect,
  note,
  password,
  select,
  spinner,
  text,
} from "@clack/prompts";
import type { SupportedClient } from "./setup/index.js";
import type { Lesson } from "./types.js";

export const common = { input: stdin, output: stdout };

export class PromptCancelledError extends Error {
  constructor() {
    super("Operation cancelled.");
    this.name = "PromptCancelledError";
  }
}

export function unwrap<T>(value: T): Exclude<T, symbol> {
  if (isCancel(value)) {
    cancel("Operation cancelled.");
    throw new PromptCancelledError();
  }
  return value as Exclude<T, symbol>;
}

export function terminalLink(text: string, url: string): string {
  const esc = "\x1b";
  return `${esc}]8;;${url}\u0007${text}${esc}]8;;\u0007`;
}

export function greenText(text: string): string {
  return stdout.isTTY ? `\x1b[32m${text}\x1b[0m` : text;
}

export function optionString(value: string | boolean | undefined): string | undefined {
  return typeof value === "string" ? value : undefined;
}

export function numberOption(value: string | boolean | undefined, fallback: number): number {
  if (value === undefined) return fallback;
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed <= 0)
    throw new Error("--limit must be a positive integer.");
  return parsed;
}

export function optionalPort(value: string | boolean | undefined): number | undefined {
  if (value === undefined) return undefined;
  const port = Number(value);
  if (!Number.isInteger(port) || port < 0 || port > 65535) {
    throw new Error("--port must be an integer from 0 to 65535.");
  }
  return port;
}

export function parseList(value?: string): string[] {
  return (
    value
      ?.split(",")
      .map((item) => item.trim())
      .filter(Boolean) ?? []
  );
}

export function formatDate(value: string): string {
  return new Intl.DateTimeFormat(undefined, { dateStyle: "medium" }).format(new Date(value));
}

export function formatLessonList(lessons: Lesson[]): string {
  if (lessons.length === 0) return "No lessons found.";
  return lessons
    .map((lesson) => {
      const concepts = lesson.concepts.join(", ") || "none";
      const suffix = lesson.status === "superseded" ? " [superseded]" : "";
      return [
        `${lesson.id.slice(0, 8)}  ${lesson.title}${suffix}`,
        `  concepts: ${concepts}`,
        `  understanding: ${lesson.understanding} | next review: ${formatDate(lesson.nextReviewAt)}`,
      ].join("\n");
    })
    .join("\n\n");
}

export function supportedClientOptions(
  detected: SupportedClient[],
): Array<{ value: SupportedClient; label: string; hint?: string }> {
  const detectedSet = new Set(detected);
  const rows: Array<[SupportedClient, string]> = [
    ["codex", "Codex"],
    ["claude", "Claude"],
    ["cursor", "Cursor"],
    ["opencode", "OpenCode"],
    ["vscode", "VS Code"],
    ["copilot", "Copilot CLI"],
    ["pi", "Pi"],
  ];
  return rows.map(([value, label]) => ({
    value,
    label,
    hint: detectedSet.has(value) ? "detected" : undefined,
  }));
}

export function validateScope(value: string): "user" | "project" {
  if (value !== "user" && value !== "project")
    throw new Error(`Unsupported scope: ${value}. Use user or project.`);
  return value;
}

export function validateClients(values: string[]): SupportedClient[] {
  const supported = new Set<SupportedClient>([
    "codex",
    "claude",
    "cursor",
    "opencode",
    "vscode",
    "copilot",
    "pi",
  ]);
  const invalid = values.filter((value) => !supported.has(value as SupportedClient));
  if (invalid.length) {
    throw new Error(
      `Unsupported client(s): ${invalid.join(", ")}. Use codex, claude, cursor, opencode, vscode, copilot, or pi.`,
    );
  }
  return [...new Set(values)] as SupportedClient[];
}

export function isAddressInUseError(error: unknown): boolean {
  if (error == null || typeof error !== "object") return false;
  if ("code" in error && (error as { code?: unknown }).code === "EADDRINUSE") return true;
  const message = error instanceof Error ? error.message : String(error);
  return /address already in use/i.test(message);
}

export async function askText(
  message: string,
  fallback: string | undefined,
  interactive: boolean,
): Promise<string> {
  if (!interactive) return fallback ?? "";
  return unwrap(await text({ message, defaultValue: fallback || undefined, ...common }));
}

export function startSpinner(message: string) {
  const state = spinner();
  state.start(message);
  return state;
}

export { intro, log, multiselect, note, password, select, text };

export function parseArgs(argv: string[]) {
  const S = { type: "string" as const };
  const B = { type: "boolean" as const };
  const { values, positionals } = nodeParseArgs({
    args: argv,
    allowPositionals: true,
    strict: false,
    options: {
      title: S,
      "original-prompt": S,
      problem: S,
      mistake: S,
      "root-cause": S,
      "fix-summary": S,
      context: S,
      "concept-explanation": S,
      "how-to-spot": S,
      "related-pitfalls": S,
      takeaway: S,
      "mistake-pattern": S,
      "when-not-applicable": S,
      concepts: S,
      "files-changed": S,
      "code-example": S,
      "bad-code-example": S,
      "good-code-example": S,
      "code-explanation": S,
      "practice-task": S,
      "review-question": S,
      "expected-answer": S,
      tool: S,
      understanding: S,
      tags: S,
      file: S,
      format: S,
      output: S,
      id: S,
      limit: S,
      port: S,
      client: S,
      scope: S,
      reason: S,
      url: S,
      key: S,
      email: S,
      password: S,
      passphrase: S,
      yes: { ...B, short: "y" },
      "include-superseded": B,
      "no-open": B,
      "dry-run": B,
      help: B,
      version: { ...B, short: "v" },
      "password-login": B,
      "capture-mode": S,
      weekly: B,
      "starter-pack": B,
      "session-start-hook": B,
    },
  });
  const command = positionals[0];
  return {
    command,
    positionals: positionals.slice(1),
    options: values as Record<string, string | boolean>,
  };
}
