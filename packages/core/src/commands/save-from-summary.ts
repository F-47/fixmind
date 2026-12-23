import fs from "node:fs";
import { stdin } from "node:process";
import { optionString } from "../cli-utils.js";
import type { Lessons } from "../lessons/index.js";
import { formatLessonQualityFeedback } from "../lessons/index.js";
import { formatRepeatNotice } from "../repeats.js";
import { isRecord } from "../utils.js";
import type { CommandDefinition } from "./registry.js";

async function saveLessonFromSummary(
  lessons: Lessons,
  options: Record<string, string | boolean>,
): Promise<void> {
  const file = optionString(options.file);
  const raw = file ? fs.readFileSync(file, "utf8") : await readStdin();
  if (!raw.trim())
    throw new Error("No JSON input received. Pipe JSON to stdin or pass --file <path>.");
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch (error) {
    throw new Error(`Invalid JSON: ${error instanceof Error ? error.message : String(error)}`);
  }
  const draft = isRecord(parsed) ? { projectPath: process.cwd(), ...parsed } : parsed;
  const { lesson, quality, repeats } = lessons.save(draft, "summary");
  console.log(`Saved lesson ${lesson.id}: ${lesson.title}`);
  const qualityLines = formatLessonQualityFeedback(quality);
  if (qualityLines.length > 0) console.log(qualityLines.join("\n"));
  if (repeats.length > 0)
    console.log(formatRepeatNotice(lesson.mistakePattern, repeats).join("\n"));
}

async function readStdin(): Promise<string> {
  let result = "";
  for await (const chunk of stdin) result += chunk.toString();
  return result;
}

export const saveFromSummaryCommand: CommandDefinition = {
  names: ["save-from-summary", "save-ai-summary"],
  usage: ["  fixmind save-from-summary [--file lesson.json] < lesson.json"],
  kind: "store",
  run: ({ options, lessons }) => saveLessonFromSummary(lessons, options),
};
