import fs from "node:fs";
import os from "node:os";
import { readConfig } from "./config.js";
import { readGitContext } from "./git.js";
import { buildGitAutofill } from "./git-autofill.js";
import { configPath } from "./paths.js";
import {
  CLIENT_NAMES,
  type ClaudePermissionState,
  claudePermissionState,
  detectClients,
  FIXMIND_SAVE_TOOL,
  hasInstructions,
  type SetupScope,
  SUPPORTED_CLIENTS,
  type SupportedClient,
} from "./setup/index.js";

interface SetupScopeStatus {
  instructions: Record<SupportedClient, boolean>;
  claudePermission: ClaudePermissionState;
}

export function buildDiagnosticsReport(
  cwd = process.cwd(),
  homeDirectory = os.homedir(),
): string[] {
  const git = readGitContext(cwd);
  const autofill = git.isRepo ? buildGitAutofill(git) : undefined;
  const configFile = configPath();
  const config = readConfig(configFile);
  const detectedClients = detectClients(homeDirectory);
  const userScope = inspectSetupScope(homeDirectory, cwd, "user");
  const projectScope = inspectSetupScope(homeDirectory, cwd, "project");

  const lines: string[] = [
    "Fixmind diagnostics",
    `Current directory: ${cwd}`,
    `Detected CLI clients on PATH: ${detectedClients.length ? detectedClients.join(", ") : "none"}`,
    `Git repository: ${git.isRepo ? "yes" : "no"}`,
  ];

  if (git.isRepo) {
    lines.push(
      git.filesChanged.length > 0
        ? `Current diff: ${git.filesChanged.length} changed file(s)${autofill?.codeExample ? " with a readable code example" : ""}`
        : "Current diff: clean working tree",
    );
    lines.push(
      `Git autofill: filesChanged=${git.filesChanged.length > 0 ? "yes" : "no"}, concepts=${autofill?.concepts.length ? "yes" : "no"}, mistakePattern=${autofill?.mistakePattern ? "yes" : "no"}, codeExample=${autofill?.codeExample ? "yes" : "no"}`,
    );
  } else {
    lines.push("Current diff: unavailable because this directory is not inside a Git repository.");
  }

  lines.push(`Capture mode: ${config.captureMode}`);
  lines.push(
    `Config file: ${fs.existsSync(configFile) ? configFile : `${configFile} (missing, using defaults)`}`,
  );
  lines.push(formatScopeStatus("User scope", userScope));
  lines.push(formatScopeStatus("Project scope", projectScope));
  lines.push("");
  lines.push("Likely reasons a lesson did not save:");

  const blockers = collectBlockers(
    git.isRepo,
    git.filesChanged.length > 0,
    userScope,
    projectScope,
  );
  if (blockers.length === 0) {
    lines.push(
      "- No obvious local blocker found. The agent may have rejected the lesson during the quality gate.",
    );
  } else {
    for (const blocker of blockers) lines.push(`- ${blocker}`);
  }

  return lines;
}

function inspectSetupScope(
  homeDirectory: string,
  projectDirectory: string,
  scope: SetupScope,
): SetupScopeStatus {
  const instructions = Object.fromEntries(
    SUPPORTED_CLIENTS.map((client) => [
      client,
      hasInstructions(client, homeDirectory, projectDirectory, scope),
    ]),
  ) as Record<SupportedClient, boolean>;
  return {
    instructions,
    claudePermission: claudePermissionState(homeDirectory, projectDirectory, scope),
  };
}

function hasAnyInstructions(status: SetupScopeStatus): boolean {
  return Object.values(status.instructions).some(Boolean);
}

function formatScopeStatus(label: string, status: SetupScopeStatus): string {
  return [
    `${label}:`,
    `  Claude save permission: ${status.claudePermission}`,
    ...SUPPORTED_CLIENTS.map(
      (client) =>
        `  ${CLIENT_NAMES[client]} instructions: ${status.instructions[client] ? "present" : "missing"}`,
    ),
  ].join("\n");
}

function collectBlockers(
  gitRepo: boolean,
  hasChanges: boolean,
  userScope: SetupScopeStatus,
  projectScope: SetupScopeStatus,
): string[] {
  const blockers: string[] = [];

  if (!gitRepo) {
    blockers.push(
      "No Git repository is available at the current path, so Fixmind cannot mine the diff for autofill.",
    );
  } else if (!hasChanges) {
    blockers.push("The working tree is clean, so there is no diff to capture.");
  }

  if (!hasAnyInstructions(userScope) && !hasAnyInstructions(projectScope)) {
    blockers.push("No Fixmind instructions were found in either the user or project scope.");
  }

  if (
    (userScope.instructions.claude || projectScope.instructions.claude) &&
    userScope.claudePermission !== "enabled" &&
    projectScope.claudePermission !== "enabled"
  ) {
    blockers.push(
      `Claude Code does not appear to allow the ${FIXMIND_SAVE_TOOL} tool in this scope.`,
    );
  }

  return blockers;
}
