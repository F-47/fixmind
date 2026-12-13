import type { LessonInput } from "../types.js";
import type { LessonQualityHint } from "./quality.js";
import { overlapRatio } from "./text-overlap.js";

const PROJECT_PATH_PATTERN = /(?:^|[\s(`'"])(?:\.{0,2}\/)?[\w@.-]+\/[\w@.-]+\/[\w@./-]*/;
const SOURCE_FILE_PATTERN =
  /(?<![\w-])[\w-]+\.(?:tsx?|jsx?|mjs|cjs|py|rs|go|rb|java|kt|swift|vue|svelte|cs|php)\b/gi;
const FRAMEWORK_NAME_PATTERN = /^[A-Z][A-Za-z0-9]*\.js$/;

const MAX_EXAMPLE_LINES = 30;

function wordCount(value: string): number {
  return value.trim().split(/\s+/).filter(Boolean).length;
}

function mentionsProjectFiles(text: string, filesChanged: string[]): boolean {
  if (PROJECT_PATH_PATTERN.test(text)) return true;
  for (const match of text.matchAll(SOURCE_FILE_PATTERN)) {
    if (!FRAMEWORK_NAME_PATTERN.test(match[0])) return true;
  }
  return filesChanged.some((file) => {
    const base = file.split(/[\\/]/).pop() ?? "";
    return base.length > 3 && text.includes(base);
  });
}

export function assessTeachingQuality(
  input: LessonInput,
  warnings: string[],
  addHint: (hint: LessonQualityHint) => void,
): void {
  if (!input.context) {
    warnings.push(
      "Quality notice: No context was captured. Add a short, self-contained scenario (what was being built and " +
        "what was observed) so the lesson still makes sense when the project is long forgotten.",
    );
    addHint({
      field: "context",
      issue: "The lesson has no standalone scenario.",
      suggestion:
        'Describe the situation in general terms, e.g. "Loading a user profile from an API, the page showed undefined for every field."',
    });
  } else if (mentionsProjectFiles(input.context, input.filesChanged ?? [])) {
    warnings.push(
      "Quality notice: context mentions project files or paths. Describe the scenario in general terms so it " +
        "reads on its own; project specifics belong in filesChanged.",
    );
    addHint({
      field: "context",
      issue: "The scenario depends on project-specific files.",
      suggestion: "Replace file names and paths with what the code was doing.",
    });
  }

  if (!input.conceptExplanation) {
    warnings.push(
      "Quality notice: No conceptExplanation was captured. Explain how the underlying mechanism works, the way " +
        "you would teach it to a teammate who has never seen this code.",
    );
    addHint({
      field: "conceptExplanation",
      issue: "The lesson states the rule but does not teach the concept behind it.",
      suggestion:
        "Explain how the API, runtime, or language feature actually behaves, in general terms.",
    });
  } else if (wordCount(input.conceptExplanation) < 25) {
    warnings.push(
      "Quality notice: conceptExplanation is very short. A reader should come away able to explain the " +
        "mechanism themselves; a one-line rule is not enough.",
    );
    addHint({
      field: "conceptExplanation",
      issue: "The concept explanation is too short to teach the mechanism.",
      suggestion:
        "Walk through what actually happens, step by step, and why that produces the symptom.",
    });
  } else if (overlapRatio(input.conceptExplanation, input.fixSummary) >= 0.8) {
    warnings.push(
      "Quality notice: conceptExplanation mostly restates fixSummary. Explain how the underlying thing works in " +
        "general, not this particular fix.",
    );
    addHint({
      field: "conceptExplanation",
      issue: "The concept explanation repeats the fix.",
      suggestion: "Describe the general mechanism; the fix itself belongs in fixSummary.",
    });
  }

  if (!input.howToSpot) {
    warnings.push(
      "Quality notice: No howToSpot was captured. Say what the bug looks like from the outside and how to " +
        "confirm it, so the reader can catch it without an AI next time.",
    );
    addHint({
      field: "howToSpot",
      issue: "The lesson does not say how to recognize this bug again.",
      suggestion: "Name the observable symptom and one concrete check that confirms the cause.",
    });
  }

  for (const [field, value] of [
    ["codeExample", input.codeExample],
    ["badCodeExample", input.badCodeExample],
    ["goodCodeExample", input.goodCodeExample],
  ] as const) {
    if (value && value.split("\n").length > MAX_EXAMPLE_LINES) {
      warnings.push(
        `Quality notice: ${field} is longer than ${MAX_EXAMPLE_LINES} lines. Use a minimal, standalone example ` +
          "that shows only the concept, not code copied from the project.",
      );
      addHint({
        field: "codeExamples",
        issue: "The code example looks like pasted project code.",
        suggestion: "Reduce it to the smallest standalone snippet that still shows the mistake.",
      });
    }
  }
}
