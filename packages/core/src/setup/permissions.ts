import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { isRecord, resolveScopeDirectory } from "./shared.js";
import type { SetupOptions, SetupScope } from "./types.js";

const FIXMIND_SAVE_TOOL = "mcp__fixmind__save_lesson";

export interface PermissionResult {
  client: "claude";
  status: "configured" | "already_configured" | "dry_run";
  filePath: string;
}

export function configurePermissions(options: SetupOptions): PermissionResult[] {
  const homeDirectory = options.homeDirectory ?? os.homedir();
  const projectDirectory = options.projectDirectory ?? process.cwd();
  const scope = options.scope ?? "user";
  return options.clients
    .filter((client): client is "claude" => client === "claude")
    .map((client) =>
      configureClaudePermissions(
        client,
        homeDirectory,
        projectDirectory,
        scope,
        Boolean(options.dryRun),
      ),
    );
}

function configureClaudePermissions(
  client: "claude",
  homeDirectory: string,
  projectDirectory: string,
  scope: SetupScope,
  dryRun: boolean,
): PermissionResult {
  const directory = path.join(
    resolveScopeDirectory(homeDirectory, projectDirectory, scope),
    ".claude",
  );
  const filePath = path.join(directory, "settings.json");
  let config: Record<string, unknown> = {};
  if (fs.existsSync(filePath)) {
    try {
      config = JSON.parse(fs.readFileSync(filePath, "utf8")) as Record<string, unknown>;
    } catch (error) {
      throw new Error(
        `Cannot configure Claude permissions because ${filePath} contains invalid JSON: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  }

  const permissions = isRecord(config.permissions) ? { ...config.permissions } : {};
  const allow = Array.isArray(permissions.allow) ? [...permissions.allow] : [];

  if (allow.includes(FIXMIND_SAVE_TOOL)) {
    return { client, status: "already_configured", filePath };
  }

  allow.push(FIXMIND_SAVE_TOOL);
  const updated = { ...config, permissions: { ...permissions, allow } };

  if (!dryRun) {
    fs.mkdirSync(directory, { recursive: true });
    if (fs.existsSync(filePath)) {
      fs.copyFileSync(filePath, `${filePath}.backup`);
    }
    fs.writeFileSync(filePath, `${JSON.stringify(updated, null, 2)}\n`, "utf8");
  }

  return { client, status: dryRun ? "dry_run" : "configured", filePath };
}
