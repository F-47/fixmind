import fs from "node:fs";
import path from "node:path";
import type { SetupScope } from "./types.js";

export interface SetupLocation {
  scope: SetupScope;
  projectDirectory: string;
}

export function readConfigFile(
  filePath: string,
  label: string,
  checkComments = false,
): Record<string, unknown> {
  if (!fs.existsSync(filePath)) return {};
  const raw = fs.readFileSync(filePath, "utf8");
  if (checkComments && hasJsonComments(raw)) {
    throw new Error(
      `${filePath} contains JSON comments, which fixmind setup cannot rewrite safely. Remove the comments or add the fixmind server entry by hand.`,
    );
  }
  try {
    return JSON.parse(raw) as Record<string, unknown>;
  } catch (error) {
    throw new Error(
      `Cannot configure ${label} because ${filePath} contains invalid JSON: ${error instanceof Error ? error.message : String(error)}`,
    );
  }
}

export function writeConfigFile(
  filePath: string,
  updated: Record<string, unknown>,
  location: SetupLocation,
): void {
  if (fs.existsSync(filePath)) {
    const backupPath = `${filePath}.backup`;
    assertWriteStaysInProject(backupPath, location);
    fs.copyFileSync(filePath, backupPath);
  }
  writeSetupFile(filePath, `${JSON.stringify(updated, null, 2)}\n`, location);
}

export function writeSetupFile(filePath: string, content: string, location: SetupLocation): void {
  assertWriteStaysInProject(filePath, location);
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, content, "utf8");
}

// A cloned repo can ship symbolic links that point setup's writes at files elsewhere on disk.
function assertWriteStaysInProject(
  filePath: string,
  { scope, projectDirectory }: SetupLocation,
): void {
  if (scope !== "project") return;
  let existing = filePath;
  while (!fs.lstatSync(existing, { throwIfNoEntry: false })) existing = path.dirname(existing);
  const fromProject = path.relative(fs.realpathSync(projectDirectory), realPath(existing));
  if (fromProject.split(path.sep)[0] === ".." || path.isAbsolute(fromProject)) {
    throw new Error(`Refusing to write ${filePath}: it links to a location outside the project.`);
  }
}

function realPath(filePath: string): string {
  try {
    return fs.realpathSync(filePath);
  } catch {
    throw new Error(
      `Refusing to write ${filePath}: it is a symbolic link that cannot be resolved.`,
    );
  }
}

function hasJsonComments(text: string): boolean {
  let inString = false;
  let escaped = false;
  for (let i = 0; i < text.length; i++) {
    const character = text[i];
    if (inString) {
      if (escaped) escaped = false;
      else if (character === "\\") escaped = true;
      else if (character === '"') inString = false;
      continue;
    }
    if (character === '"') {
      inString = true;
    } else if (character === "/" && (text[i + 1] === "/" || text[i + 1] === "*")) {
      return true;
    }
  }
  return false;
}
