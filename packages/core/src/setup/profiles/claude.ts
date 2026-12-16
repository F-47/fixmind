import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { isRecord } from "../../utils.js";
import { readConfigFile, writeConfigFile } from "../config-file.js";
import type { PermissionResult } from "../permissions.js";
import type { ClientProfile } from "../profile.js";
import { commandExists, resolveScopeDirectory } from "../shared.js";
import type { SetupOptions, SetupScope } from "../types.js";

export const FIXMIND_SAVE_TOOL = "mcp__fixmind__save_lesson";

export type ClaudePermissionState = "enabled" | "missing" | "invalid";

function claudeSettingsPath(
  homeDirectory: string,
  projectDirectory: string,
  scope: SetupScope,
): string {
  return path.join(
    resolveScopeDirectory(homeDirectory, projectDirectory, scope),
    ".claude",
    "settings.json",
  );
}

export function claudePermissionState(
  homeDirectory: string,
  projectDirectory: string,
  scope: SetupScope,
): ClaudePermissionState {
  const filePath = claudeSettingsPath(homeDirectory, projectDirectory, scope);
  if (!fs.existsSync(filePath)) return "missing";
  try {
    const parsed: unknown = JSON.parse(fs.readFileSync(filePath, "utf8"));
    const permissions = isRecord(parsed) && isRecord(parsed.permissions) ? parsed.permissions : {};
    const allow = Array.isArray(permissions.allow) ? permissions.allow : [];
    return allow.includes(FIXMIND_SAVE_TOOL) ? "enabled" : "missing";
  } catch {
    return "invalid";
  }
}

function configureClaudePermissions({
  homeDirectory = os.homedir(),
  projectDirectory = process.cwd(),
  scope = "user",
  dryRun,
}: SetupOptions): PermissionResult {
  const client = "claude";
  const filePath = claudeSettingsPath(homeDirectory, projectDirectory, scope);

  const config = readConfigFile(filePath, "Claude permissions");

  const permissions = isRecord(config.permissions) ? { ...config.permissions } : {};
  const allow = Array.isArray(permissions.allow) ? [...permissions.allow] : [];

  if (allow.includes(FIXMIND_SAVE_TOOL)) {
    return { client, status: "already_configured", filePath };
  }

  allow.push(FIXMIND_SAVE_TOOL);
  const updated = { ...config, permissions: { ...permissions, allow } };

  if (!dryRun) {
    writeConfigFile(filePath, updated, { scope, projectDirectory });
  }

  return { client, status: dryRun ? "dry_run" : "configured", filePath };
}

export function injectionHookCommand(platform: NodeJS.Platform = process.platform): string {
  if (commandExists("fixmind")) return "fixmind inject";
  if (platform === "win32") return "cmd /c npx -y fixmind inject";
  return "npx -y fixmind inject";
}

export interface SessionStartHookResult {
  status: "configured" | "already_configured" | "dry_run";
  filePath: string;
}

export function configureSessionStartHook(options: {
  homeDirectory?: string;
  projectDirectory?: string;
  scope?: SetupScope;
  dryRun?: boolean;
  platform?: NodeJS.Platform;
}): SessionStartHookResult {
  const homeDirectory = options.homeDirectory ?? os.homedir();
  const projectDirectory = options.projectDirectory ?? process.cwd();
  const scope = options.scope ?? "user";
  const dryRun = Boolean(options.dryRun);
  const command = injectionHookCommand(options.platform);

  const filePath = claudeSettingsPath(homeDirectory, projectDirectory, scope);
  const config = readConfigFile(filePath, "the session-start hook");

  if (hasFixmindSessionStartHook(config)) {
    return { status: "already_configured", filePath };
  }

  const hooks = isRecord(config.hooks) ? { ...config.hooks } : {};
  const sessionStart = Array.isArray(hooks.SessionStart)
    ? ([...hooks.SessionStart] as Array<Record<string, unknown>>)
    : [];
  sessionStart.push({
    hooks: [{ type: "command", command }],
  });
  hooks.SessionStart = sessionStart;
  const updated = { ...config, hooks };

  if (!dryRun) {
    writeConfigFile(filePath, updated, { scope, projectDirectory });
  }

  return { status: dryRun ? "dry_run" : "configured", filePath };
}

function hasFixmindSessionStartHook(config: Record<string, unknown>): boolean {
  if (!isRecord(config.hooks)) return false;
  const entries = config.hooks.SessionStart;
  if (!Array.isArray(entries)) return false;
  for (const entry of entries) {
    if (!isRecord(entry) || !Array.isArray(entry.hooks)) continue;
    for (const hook of entry.hooks) {
      if (
        isRecord(hook) &&
        typeof hook.command === "string" &&
        hook.command.includes("fixmind inject")
      ) {
        return true;
      }
    }
  }
  return false;
}

export const claude: ClientProfile = {
  name: "Claude",
  command: "claude",
  mcp: { scoped: true },
  instructions: { project: "CLAUDE.md", user: ".claude/CLAUDE.md" },
  permission: configureClaudePermissions,
  hook: {
    defaultScope: "user",
    label: "Session-start hook",
    setupPrompt: "Inject relevant lessons when Claude Code sessions start?",
    restartHint: " (restart Claude Code sessions to pick it up)",
    configure: configureSessionStartHook,
  },
};
