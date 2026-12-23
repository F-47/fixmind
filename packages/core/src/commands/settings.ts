import { stdin, stdout } from "node:process";
import { common, optionString, select, unwrap } from "../cli-utils.js";
import { readConfig, setCaptureMode, setDailyReviewLimit } from "../config.js";
import { initializeDataDirectory } from "../storage/index.js";
import type { CommandDefinition } from "./registry.js";

export const settingsCommand: CommandDefinition = {
  names: ["settings"],
  usage: ["  fixmind settings [--capture-mode strict|balanced] [--daily-limit <1-500>]"],
  kind: "standalone",
  run: ({ options }) => runSettings(options),
};

async function runSettings(options: Record<string, string | boolean>): Promise<void> {
  initializeDataDirectory();
  const current = readConfig();
  const interactive = stdin.isTTY && stdout.isTTY;
  const dailyLimitInput = optionString(options["daily-limit"]);
  if (dailyLimitInput !== undefined) {
    setDailyReviewLimit(Number(dailyLimitInput));
    console.log(`Daily review limit set to ${readConfig().dailyReviewLimit} lessons.`);
    if (optionString(options["capture-mode"]) === undefined) return;
  }
  const captureModeInput = optionString(options["capture-mode"]);
  const captureMode = captureModeInput
    ? validateCaptureMode(captureModeInput)
    : await chooseCaptureMode(current.captureMode, interactive);
  setCaptureMode(captureMode);
  console.log(`Capture mode set to ${captureMode}.`);
  console.log(
    captureMode === "balanced"
      ? "Balanced mode captures more borderline fixes; the quality gate still rejects shallow lessons."
      : "Strict mode keeps capture conservative and only logs clear learning-worthy fixes.",
  );
}

export async function chooseCaptureMode(
  current: "strict" | "balanced",
  interactive = stdin.isTTY && stdout.isTTY,
): Promise<"strict" | "balanced"> {
  if (!interactive) return current;

  const selected = await select({
    message: "Capture mode",
    options: [
      {
        value: "strict",
        label: "Strict",
        hint: "Default. Capture only clear, learning-worthy fixes.",
      },
      {
        value: "balanced",
        label: "Balanced",
        hint: "Capture more borderline fixes, while still rejecting junk.",
      },
    ],
    initialValue: current,
    ...common,
  });
  return unwrap(selected) as "strict" | "balanced";
}

export function validateCaptureMode(value: string): "strict" | "balanced" {
  if (value !== "strict" && value !== "balanced") {
    throw new Error("Unsupported capture mode: use strict or balanced.");
  }
  return value;
}
