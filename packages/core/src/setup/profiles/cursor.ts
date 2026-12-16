import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { writeSetupFile } from "../config-file.js";
import type { ClientProfile } from "../profile.js";
import type { SetupScope } from "../types.js";

const CURSOR_MEMORY_RULE_MARKER = "fixmind:memory-rule";

const CURSOR_MEMORY_RULE_BODY = `\
<!-- ${CURSOR_MEMORY_RULE_MARKER} -->
At the start of a task in this repository, and before fixing any bug, call the
fixmind \`memory\` tool with a short query describing the task: the component,
API, or error message involved. Apply the returned lessons' takeaways so the
same mistake is not repeated. After fixing a meaningful bug, save the new lesson
with \`save_lesson\` as usual.`;

export interface CursorMemoryRuleResult {
  status: "written" | "already_configured" | "dry_run";
  filePath: string;
}

export function configureCursorMemoryRule(options: {
  homeDirectory?: string;
  projectDirectory?: string;
  scope?: SetupScope;
  dryRun?: boolean;
}): CursorMemoryRuleResult {
  const homeDirectory = options.homeDirectory ?? os.homedir();
  const projectDirectory = options.projectDirectory ?? process.cwd();
  const scope = options.scope ?? "project";
  const dryRun = Boolean(options.dryRun);

  const baseDirectory = scope === "project" ? projectDirectory : homeDirectory;
  const filePath = path.join(baseDirectory, ".cursor", "rules", "fixmind-memory.mdc");

  const existing = fs.existsSync(filePath) ? fs.readFileSync(filePath, "utf8") : "";
  const content = [
    "---",
    "description: Fixmind - recall lessons before tasks",
    "alwaysApply: true",
    "---",
    "",
    CURSOR_MEMORY_RULE_BODY,
    "",
  ].join("\n");

  if (existing.includes(CURSOR_MEMORY_RULE_MARKER)) {
    return { status: "already_configured", filePath };
  }

  if (!dryRun) {
    writeSetupFile(filePath, content, { scope, projectDirectory });
  }

  return { status: dryRun ? "dry_run" : "written", filePath };
}

export const cursor: ClientProfile = {
  name: "Cursor",
  command: "cursor",
  detectDirectory: ".cursor",
  mcp: {
    fileName: "mcp.json",
    wrapperKey: "mcpServers",
    checkComments: false,
    scopeDirectory: (home, project, scope) =>
      path.join(scope === "user" ? home : project, ".cursor"),
    serverEntry: ({ command, args }) => ({ command, args }),
  },
  instructions: {
    project: ".cursor/rules/fixmind.mdc",
    unsupported:
      "Cursor keeps user-wide rules in Settings > Rules, not in a file; rerun setup with --scope project to write .cursor/rules/fixmind.mdc.",
    marker: "alwaysApply: true",
    render: (body) =>
      [
        "---",
        `description: Fixmind — save learning lessons after bug fixes`,
        "alwaysApply: true",
        "---",
        "",
        body,
        "",
      ].join("\n"),
  },
  hook: {
    defaultScope: "project",
    label: "Cursor memory rule",
    projectOnlyError:
      "Cursor only reads rule files from a project's .cursor/rules folder. Run this inside the project with --scope project.",
    configure: configureCursorMemoryRule,
  },
};
