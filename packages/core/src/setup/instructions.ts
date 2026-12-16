import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { writeSetupFile } from "./config-file.js";
import { profiles } from "./profiles/index.js";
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
  const render = profiles[client].instructions.render;
  if (render) return render(INSTRUCTION_BODY);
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

export function instructionFilePath(
  client: SupportedClient,
  homeDirectory: string,
  projectDirectory: string,
  scope: SetupScope,
): string | undefined {
  const directory = resolveScopeDirectory(homeDirectory, projectDirectory, scope);
  const relative = profiles[client].instructions[scope];
  return relative ? path.join(directory, relative) : undefined;
}

function instructionMarker(client: SupportedClient): string {
  return profiles[client].instructions.marker ?? `${INSTRUCTION_MARKER}:start`;
}

export function hasInstructions(
  client: SupportedClient,
  homeDirectory: string,
  projectDirectory: string,
  scope: SetupScope,
): boolean {
  const filePath = instructionFilePath(client, homeDirectory, projectDirectory, scope);
  if (!filePath || !fs.existsSync(filePath)) return false;
  return fs.readFileSync(filePath, "utf8").includes(instructionMarker(client));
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
      detail: profiles[client].instructions.unsupported,
    };
  }
  const block = instructionBlock(client);
  const existing = fs.existsSync(filePath) ? fs.readFileSync(filePath, "utf8") : "";

  if (existing.includes(instructionMarker(client))) {
    return { client, status: "already_configured", filePath };
  }

  if (!dryRun) {
    const content = existing ? `${existing.trimEnd()}\n\n${block}` : block;
    writeSetupFile(filePath, content, { scope, projectDirectory });
  }

  return { client, status: dryRun ? "dry_run" : "written", filePath };
}
