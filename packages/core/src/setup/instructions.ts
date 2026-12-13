import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { resolveScopeDirectory } from "./shared.js";
import type { SetupOptions, SetupScope, SupportedClient } from "./types.js";

const INSTRUCTION_MARKER = "fixmind:instructions";

const INSTRUCTION_BODY = `\
After fixing any meaningful bug or resolving a real coding mistake, always call \
the fixmind save_lesson MCP tool before finishing your response.

Call it for: bugs, incorrect API usage, wrong assumptions, bad state management, \
logic errors, missing cleanup, security issues.

Skip it for: renaming files or variables, formatting changes, moving code between \
files, generated files, or adding comments without logic changes.

When code is involved, always provide badCodeExample and goodCodeExample.

When the mistake involves a documented API or concept, add tags: [{ name, url }] \
linking to the official docs (MDN, the framework's docs, etc.). Only set url when \
you're confident it's a real page — otherwise omit it and the tag still shows as a \
label.`;

function instructionBlock(client: SupportedClient): string {
  if (client === "cursor") {
    return [
      "---",
      `description: Fixmind — save learning lessons after bug fixes`,
      "alwaysApply: true",
      "---",
      "",
      INSTRUCTION_BODY,
      "",
    ].join("\n");
  }
  return [
    `<!-- ${INSTRUCTION_MARKER}:start -->`,
    "## Fixmind — Always Save Learning Lessons",
    "",
    INSTRUCTION_BODY,
    `<!-- ${INSTRUCTION_MARKER}:end -->`,
    "",
  ].join("\n");
}

export interface InstructionResult {
  client: SupportedClient;
  status: "written" | "already_configured" | "dry_run" | "not_supported";
  filePath: string;
  detail?: string;
}

export function configureInstructions(options: SetupOptions): InstructionResult[] {
  const homeDirectory = options.homeDirectory ?? os.homedir();
  const projectDirectory = options.projectDirectory ?? process.cwd();
  const scope = options.scope ?? "user";
  return options.clients.map((client) =>
    injectInstruction(client, homeDirectory, projectDirectory, scope, Boolean(options.dryRun)),
  );
}

// Returns the file that should receive the Fixmind instruction block for a
// client, or undefined when the client has no instruction file for the chosen
// scope (VS Code, Copilot CLI, and Pi only read project-scope instructions).
export function instructionFilePath(
  client: SupportedClient,
  homeDirectory: string,
  projectDirectory: string,
  scope: SetupScope,
): string | undefined {
  const directory = resolveScopeDirectory(homeDirectory, projectDirectory, scope);
  if (client === "claude") {
    return scope === "project"
      ? path.join(directory, "CLAUDE.md")
      : path.join(directory, ".claude", "CLAUDE.md");
  }
  if (client === "opencode") {
    return scope === "user"
      ? path.join(homeDirectory, ".config", "opencode", "AGENTS.md")
      : path.join(directory, "AGENTS.md");
  }
  if (client === "vscode" || client === "copilot") {
    return scope === "project"
      ? path.join(projectDirectory, ".github", "copilot-instructions.md")
      : undefined;
  }
  if (client === "pi") {
    return scope === "project" ? path.join(projectDirectory, "AGENTS.md") : undefined;
  }
  if (client === "codex") return path.join(directory, "AGENTS.md");
  return path.join(directory, ".cursor", "rules", "fixmind.mdc");
}

function notSupportedInstructionDetail(client: "vscode" | "copilot" | "pi"): string {
  return client === "pi"
    ? "Pi reads AGENTS.md from the project; rerun setup with --scope project to write Fixmind instructions."
    : "This client reads .github/copilot-instructions.md from the project; rerun setup with --scope project to write Fixmind instructions.";
}

function injectInstruction(
  client: SupportedClient,
  homeDirectory: string,
  projectDirectory: string,
  scope: SetupScope,
  dryRun: boolean,
): InstructionResult {
  const filePath = instructionFilePath(client, homeDirectory, projectDirectory, scope);
  if (!filePath) {
    return {
      client,
      status: "not_supported",
      filePath: "",
      detail: notSupportedInstructionDetail(client as "vscode" | "copilot" | "pi"),
    };
  }
  const block = instructionBlock(client);
  const marker = client === "cursor" ? "alwaysApply: true" : `${INSTRUCTION_MARKER}:start`;

  const existing = fs.existsSync(filePath) ? fs.readFileSync(filePath, "utf8") : "";

  if (existing.includes(marker)) {
    return { client, status: "already_configured", filePath };
  }

  if (!dryRun) {
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    const content = existing ? `${existing.trimEnd()}\n\n${block}` : block;
    fs.writeFileSync(filePath, content, "utf8");
  }

  return { client, status: dryRun ? "dry_run" : "written", filePath };
}
