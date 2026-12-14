import fs from "node:fs";
import path from "node:path";
import { configPath } from "./paths.js";
import { isRecord } from "./utils.js";

export type CaptureMode = "strict" | "balanced";

export interface FixmindConfig {
  captureMode: CaptureMode;
}

export const DEFAULT_CONFIG: FixmindConfig = { captureMode: "strict" };

function captureModeOf(value: unknown): CaptureMode {
  return value === "balanced" ? "balanced" : "strict";
}

export function readConfig(filePath = configPath()): FixmindConfig {
  try {
    const parsed: unknown = JSON.parse(fs.readFileSync(filePath, "utf8"));
    return { captureMode: captureModeOf(isRecord(parsed) ? parsed.captureMode : undefined) };
  } catch {
    return { ...DEFAULT_CONFIG };
  }
}

function readConfigForUpdate(filePath: string): Record<string, unknown> {
  if (!fs.existsSync(filePath)) return {};
  let parsed: unknown;
  try {
    parsed = JSON.parse(fs.readFileSync(filePath, "utf8"));
  } catch (error) {
    throw new Error(
      `Not changing ${filePath}: it isn't valid JSON (${error instanceof Error ? error.message : String(error)}). Fix or delete it, then try again.`,
    );
  }
  if (!isRecord(parsed))
    throw new Error(`Not changing ${filePath}: it doesn't hold a JSON object.`);
  return parsed;
}

export function setCaptureMode(captureMode: CaptureMode, filePath = configPath()): void {
  const next = { ...readConfigForUpdate(filePath), captureMode };
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, `${JSON.stringify(next, null, 2)}\n`, "utf8");
}
