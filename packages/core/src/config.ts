import fs from "node:fs";
import path from "node:path";
import { configPath } from "./paths.js";
import { isRecord } from "./utils.js";

export type CaptureMode = "strict" | "balanced";

export interface FixmindConfig {
  captureMode: CaptureMode;
  dailyReviewLimit: number;
}

export const DEFAULT_DAILY_REVIEW_LIMIT = 20;
export const MAX_DAILY_REVIEW_LIMIT = 500;

export const DEFAULT_CONFIG: FixmindConfig = {
  captureMode: "strict",
  dailyReviewLimit: DEFAULT_DAILY_REVIEW_LIMIT,
};

function captureModeOf(value: unknown): CaptureMode {
  return value === "balanced" ? "balanced" : "strict";
}

export function isDailyReviewLimit(value: unknown): value is number {
  return (
    Number.isInteger(value) && (value as number) >= 1 && (value as number) <= MAX_DAILY_REVIEW_LIMIT
  );
}

export function readConfig(filePath = configPath()): FixmindConfig {
  try {
    const parsed: unknown = JSON.parse(fs.readFileSync(filePath, "utf8"));
    const record = isRecord(parsed) ? parsed : {};
    return {
      captureMode: captureModeOf(record.captureMode),
      dailyReviewLimit: isDailyReviewLimit(record.dailyReviewLimit)
        ? record.dailyReviewLimit
        : DEFAULT_DAILY_REVIEW_LIMIT,
    };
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
  updateConfig({ captureMode }, filePath);
}

export function setDailyReviewLimit(dailyReviewLimit: number, filePath = configPath()): void {
  if (!isDailyReviewLimit(dailyReviewLimit)) {
    throw new Error(
      `The daily review limit must be a whole number from 1 to ${MAX_DAILY_REVIEW_LIMIT}.`,
    );
  }
  updateConfig({ dailyReviewLimit }, filePath);
}

function updateConfig(changes: Partial<FixmindConfig>, filePath: string): void {
  const next = { ...readConfigForUpdate(filePath), ...changes };
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, `${JSON.stringify(next, null, 2)}\n`, "utf8");
}
