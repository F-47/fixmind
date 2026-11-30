import type { LessonInput, Tag, Understanding } from "./types.js";

const UNDERSTANDING = new Set<Understanding>([
  "understood",
  "partial",
  "copied_blindly",
  "unknown",
]);

export const MAX_TEACHING_FIELD_LENGTH = {
  context: 1500,
  conceptExplanation: 5000,
  howToSpot: 2500,
  relatedPitfalls: 2500,
} as const;

function boundedOptionalString(
  value: unknown,
  field: keyof typeof MAX_TEACHING_FIELD_LENGTH,
): string | undefined {
  const text = optionalString(value);
  const max = MAX_TEACHING_FIELD_LENGTH[field];
  if (text !== undefined && text.length > max) {
    throw new Error(`Invalid lesson: ${field} must be at most ${max} characters.`);
  }
  return text;
}

function optionalString(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  const trimmed = value.trim();
  return trimmed === "" ? undefined : trimmed;
}

function requiredString(value: unknown, field: string): string {
  if (typeof value !== "string" || value.trim() === "") {
    throw new Error(`Invalid lesson: ${field} is required.`);
  }
  return value.trim();
}

const REFACTOR_PATTERN =
  /\b(mov(e|ing|ed)|extract(ed|ing)?|split(ting)?|rename(d|ing)?|refactor(ed|ing)?|reorganiz(e|ed|ing)|relocat(e|ed|ing))\b/i;

// Visual/styling vocabulary with no behavior implication on its own.
const UI_ONLY_PATTERN =
  /\b(css|class ?name|styles?|styling|padding|margins?|colou?rs?|fonts?|spacing|alignment|border-radius|background|hover state|theme colou?r|pixels?|px)\b/i;

// Words that indicate a real behavior/runtime symptom was involved, even if
// styling vocabulary also appears (e.g. "the overflow caused a crash").
const BEHAVIOR_SIGNAL_PATTERN =
  /\b(crash(es|ed|ing)?|error|exception|throws?|thrown|undefined|null|nan|infinite|leak(s|ed|ing)?|race condition|stale|wrong|incorrect|fail(s|ed|ure|ing)?|broke|broken|bug|freeze[sd]?|hangs?|timeout|data loss|security|injection|overflow|deadlock|duplicate|missing|404|500|memory|unresponsive|crashes|unclickable|inaccessible|non-interactive)\b/i;

// Boilerplate that describes "a fix happened" without saying anything
// specific about what was wrong or why.
const GENERIC_PHRASE_PATTERN =
  /\b(the code was wrong|there was a bug|fixed (?:the|a|an) (?:bug|issue|problem)|something was (?:wrong|broken)|made it work|resolved the issue|improved the code|cleaned up the code|general improvement|did ?n't work(?: correctly| properly)?|wasn'?t working|not working (?:correctly|properly)?)\b/i;

// Review questions that only ask the reader to recall/describe the diff,
// with no transfer to a different situation.
const RECALL_ONLY_QUESTION_PATTERN =
  /\b(what did you change|what (?:was|did) the (?:fix|change)|summari[sz]e (?:the|your) fix|describe (?:the|your) (?:fix|change)|what changed|how did you fix (?:it|this|the bug|the issue|the problem)|what was the fix)\b/i;

// fixSummary that starts by describing the edit itself ("Added a null
// check...") rather than why that edit fixes the root cause.
const PATCH_VERB_PATTERN =
  /^(added|removed|changed|replaced|updated|renamed|set|used|called|wrapped|switched|introduced|deleted|inserted|moved|extracted)\b/i;
const PROJECT_PATH_PATTERN = /(?:^|[\s(`'"])(?:\.{0,2}\/)?[\w@.-]+\/[\w@.-]+\/[\w@./-]*/;
const SOURCE_FILE_PATTERN =
  /(?<![\w-])[\w-]+\.(?:tsx?|jsx?|mjs|cjs|py|rs|go|rb|java|kt|swift|vue|svelte|cs|php)\b/gi;
const FRAMEWORK_NAME_PATTERN = /^[A-Z][A-Za-z0-9]*\.js$/;

const MAX_EXAMPLE_LINES = 30;

const WHY_INDICATOR_PATTERN =
  /\b(because|since|so that|which means|this ensures|no longer|instead of|rather than|avoids?|prevents?|ensures?|so it|so the|guarantees?|means that|to avoid|to prevent)\b/i;

export type LessonQualityField =
  | "problem"
  | "mistake"
  | "rootCause"
  | "fixSummary"
  | "takeaway"
  | "whenNotApplicable"
  | "concepts"
  | "reviewQuestions"
  | "codeExamples"
  | "filesChanged"
  | "mistakePattern"
  | "context"
  | "conceptExplanation"
  | "howToSpot";

export interface LessonQualityHint {
  field: LessonQualityField;
  issue: string;
  suggestion: string;
  autofill?: string;
}

function normalizeForComparison(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

// Words longer than 3 characters carry most of the meaning of a sentence;
// short connectors (the, and, was, for...) inflate overlap artificially.
function significantWords(value: string): Set<string> {
  return new Set(
    normalizeForComparison(value)
      .split(" ")
      .filter((word) => word.length > 3),
  );
}

// Fraction of `a`'s significant words that also appear in `b` - high values
// mean `a` is mostly a reshuffling of `b`'s vocabulary rather than new content.
function overlapRatio(a: string, b: string): number {
  const wordsA = significantWords(a);
  if (wordsA.size === 0) return 0;
  const wordsB = significantWords(b);
  let shared = 0;
  for (const word of wordsA) if (wordsB.has(word)) shared++;
  return shared / wordsA.size;
}

// A field only counts as a generic placeholder if, once the matched
// boilerplate phrase is removed, nothing specific is left - i.e. the field
// IS basically the boilerplate, not a real sentence that happens to start
// with it (e.g. "Fixed the bug by changing X because Y" is specific even
// though it starts with "fixed the bug").
function isGenericPlaceholder(value: string): boolean {
  const match = GENERIC_PHRASE_PATTERN.exec(value);
  if (!match) return false;
  const remainder = value.slice(0, match.index) + value.slice(match.index + match[0].length);
  return significantWords(remainder).size < 3;
}

export interface LessonQualityResult {
  /** Hard failures - the lesson should not be saved until these are fixed. */
  errors: string[];
  /** Soft issues - the lesson is saved, but the caller is told how to improve it. */
  warnings: string[];
  /** Concrete field-level hints that can be shown as suggestions or autofill prompts. */
  fieldHints: LessonQualityHint[];
}

/**
 * Decides whether a lesson is a "real" learning-worthy fix versus a mechanical
 * change or a shallow restatement of the same sentence across fields. This is
 * the enforcement side of the MCP_INSTRUCTIONS checklist: the AI is told what
 * a good lesson looks like, and this function rejects lessons that ignore it.
 */
export function assessLessonQuality(input: LessonInput): LessonQualityResult {
  const errors: string[] = [];
  const warnings: string[] = [];
  const fieldHints: LessonQualityHint[] = [];
  const seenHints = new Set<string>();

  const addHint = (hint: LessonQualityHint): void => {
    const key = `${hint.field}|${hint.issue}|${hint.suggestion}|${hint.autofill ?? ""}`;
    if (seenHints.has(key)) return;
    seenHints.add(key);
    fieldHints.push(hint);
  };

  const hasBadExample = Boolean(input.badCodeExample);
  const hasGoodSide = Boolean(input.goodCodeExample || input.codeExample);
  const hasCodeExamples = hasBadExample && hasGoodSide;

  const narrative = `${input.problem} ${input.mistake} ${input.fixSummary}`;
  const hasBehaviorSignal = BEHAVIOR_SIGNAL_PATTERN.test(narrative);

  if (
    !hasCodeExamples &&
    !hasBehaviorSignal &&
    REFACTOR_PATTERN.test(input.mistake) &&
    REFACTOR_PATTERN.test(input.fixSummary)
  ) {
    errors.push(
      "This reads like a mechanical change (move/rename/extract/split/refactor) with no behavior change and no " +
        "broken-vs-corrected code. Mechanical changes should not be saved as lessons. If a real bug was fixed, " +
        "describe the behavior difference in mistake/fixSummary and include badCodeExample/goodCodeExample.",
    );
    addHint({
      field: "codeExamples",
      issue: "This looks like a mechanical edit with no broken-vs-corrected comparison.",
      suggestion:
        "Show the behavior difference with badCodeExample and goodCodeExample so the lesson captures the actual bug.",
    });
  }

  if (UI_ONLY_PATTERN.test(narrative) && !hasBehaviorSignal) {
    errors.push(
      "This reads like a UI-only or styling-only change (colors, spacing, className, fonts, etc.) with no " +
        "described user-facing bug or behavior change. Styling tweaks should not be saved as lessons. If this " +
        "actually fixed a behavior (an element became unclickable, content overflowed and broke layout, etc.), " +
        "describe that BEHAVIOR in problem/mistake/fixSummary, not just the visual change.",
    );
    addHint({
      field: "problem",
      issue: "The lesson reads like a styling tweak without a clear user-facing bug.",
      suggestion: "Name the broken behavior first, then explain how the visual change caused it.",
    });
  }

  for (const [field, value] of [
    ["mistake", input.mistake],
    ["rootCause", input.rootCause],
    ["fixSummary", input.fixSummary],
  ] as const) {
    if (isGenericPlaceholder(value)) {
      errors.push(
        `${field} ("${value}") is a generic placeholder, not a specific description. State exactly what was ` +
          `wrong or what changed - name the function, condition, or value involved - instead of a generic ` +
          `phrase like "fixed the bug" or "the code was wrong".`,
      );
      addHint({
        field,
        issue: "This field is too generic to teach anything reusable.",
        suggestion: "Name the exact condition, function, or value that caused the failure.",
      });
    }
  }

  if (normalizeForComparison(input.rootCause) === normalizeForComparison(input.mistake)) {
    errors.push(
      "rootCause just repeats mistake word-for-word. rootCause must explain WHY the mistake happened " +
        "(the underlying cause), not restate what went wrong.",
    );
  } else if (normalizeForComparison(input.rootCause) === normalizeForComparison(input.problem)) {
    errors.push(
      "rootCause just repeats problem word-for-word. rootCause must explain the underlying cause of the " +
        "symptom, not restate the symptom itself.",
    );
  } else if (overlapRatio(input.rootCause, input.mistake) >= 0.8) {
    warnings.push(
      "Quality notice: rootCause is almost entirely reworded from mistake. Make sure it explains the " +
        "MECHANISM behind the mistake (why it caused the symptom), not just a rephrasing of the same sentence.",
    );
    addHint({
      field: "rootCause",
      issue: "rootCause is too close to mistake.",
      suggestion:
        "Describe the underlying mechanism: what runtime assumption failed, and why that produced the symptom.",
    });
  }

  if (normalizeForComparison(input.fixSummary) === normalizeForComparison(input.mistake)) {
    errors.push(
      "fixSummary just repeats mistake word-for-word. fixSummary must explain WHY the fix resolves the root " +
        "cause, not restate the mistake.",
    );
  } else if (
    PATCH_VERB_PATTERN.test(input.fixSummary.trim()) &&
    !WHY_INDICATOR_PATTERN.test(input.fixSummary)
  ) {
    warnings.push(
      'Quality notice: fixSummary reads like a description of the patch ("Added/Changed/Replaced ...") ' +
        'without saying why that change fixes the root cause. Add the reason, e.g. "... because ..." or ' +
        '"... so that ...".',
    );
    addHint({
      field: "fixSummary",
      issue: "This reads like a patch note instead of a mechanism.",
      suggestion: "Add the reason the change works, not only the edit itself.",
    });
  }

  if (
    input.reviewQuestions.length > 0 &&
    input.reviewQuestions.every((question) => RECALL_ONLY_QUESTION_PATTERN.test(question.question))
  ) {
    errors.push(
      'Every review question just asks the reader to recall or describe the fix (e.g. "what did you change"). ' +
        "At least one review question must be a TRANSFER question: apply the lesson to a different situation, " +
        "spot the same mistake in different code, or predict an outcome under different conditions.",
    );
    addHint({
      field: "reviewQuestions",
      issue: "The questions only ask for recall.",
      suggestion:
        "Rewrite one question to transfer the rule to a different code path or predict what happens under changed conditions.",
      autofill:
        "A teammate uses the same pattern in a different component. What happens, and how should they adapt it?",
    });
  }

  if (hasBadExample !== hasGoodSide) {
    warnings.push(
      `Quality notice: Only one side of the broken/corrected comparison was provided. Add ${
        hasBadExample ? "goodCodeExample" : "badCodeExample"
      } so the dashboard can show a meaningful broken-vs-corrected comparison.`,
    );
    addHint({
      field: "codeExamples",
      issue: "Only one side of the code comparison is present.",
      suggestion: `Add ${hasBadExample ? "goodCodeExample" : "badCodeExample"} so the lesson shows both the broken and corrected versions.`,
    });
  } else if (!hasCodeExamples && (input.filesChanged ?? []).length > 0) {
    warnings.push(
      "Quality notice: No code examples were captured. Add badCodeExample and goodCodeExample to make this lesson useful for future review.",
    );
    addHint({
      field: "codeExamples",
      issue: "Changed files were captured, but no code comparison was.",
      suggestion: "Add badCodeExample and goodCodeExample to make the fix reviewable later.",
    });
  }

  assessTeachingQuality(input, warnings, addHint);

  const inferredPattern = inferMistakePattern(input);
  if (!input.mistakePattern && inferredPattern) {
    addHint({
      field: "mistakePattern",
      issue: "A reusable mistake pattern looks inferable from the lesson text.",
      suggestion:
        "Consider adding a short reusable label so similar lessons are easier to spot later.",
      autofill: inferredPattern,
    });
  }

  return { errors, warnings, fieldHints };
}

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

function assessTeachingQuality(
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

const LITERAL_ESCAPE_PATTERN = /\\[nrt]/g;

// Catches the case where a caller writes the two characters "\" + "n" (etc.)
// instead of an actual line break, flattening a multi-line snippet onto one
// line. Real newline/tab characters in the value mean it was escaped correctly.
export function assertRealLineBreaks(value: string, field: string): void {
  const literalEscapes = value.match(LITERAL_ESCAPE_PATTERN);
  if (!literalEscapes || literalEscapes.length < 2) return;
  if (/[\n\r\t]/.test(value)) return;
  throw new Error(
    `Invalid lesson: ${field} contains literal "\\n"/"\\t" characters instead of real line breaks. ` +
      `Write the snippet with actual newlines in the string value (not the two-character sequence backslash-n).`,
  );
}

function stringArray(value: unknown, field: string, required = false): string[] {
  if (value === undefined && !required) return [];
  if (!Array.isArray(value) || value.some((item) => typeof item !== "string")) {
    throw new Error(`Invalid lesson: ${field} must be an array of strings.`);
  }
  const result = value.map((item) => item.trim()).filter(Boolean);
  if (required && result.length === 0) {
    throw new Error(`Invalid lesson: ${field} must contain at least one value.`);
  }
  return result;
}

function parseTags(value: unknown): Tag[] {
  if (value === undefined) return [];
  if (!Array.isArray(value)) throw new Error("Invalid lesson: tags must be an array.");
  return value.map((item, index) => {
    if (typeof item === "string") return { name: item.trim() };
    if (item && typeof item === "object" && !Array.isArray(item)) {
      const tag = item as Record<string, unknown>;
      if (typeof tag.name !== "string" || tag.name.trim() === "") {
        throw new Error(`Invalid lesson: tags[${index}].name is required.`);
      }
      return {
        name: tag.name.trim(),
        ...(typeof tag.url === "string" && tag.url.trim() ? { url: tag.url.trim() } : {}),
      };
    }
    throw new Error(`Invalid lesson: tags[${index}] must be a string or { name, url? } object.`);
  });
}

function inferMistakePattern(input: LessonInput): string | undefined {
  const text =
    `${input.title} ${input.problem} ${input.mistake} ${input.rootCause} ${input.fixSummary}`.toLowerCase();
  if (/(hydration|localstorage|server-side rendering|browser-only)/i.test(text))
    return "Hydration timing";
  if (/(slice|pagination|page size|off-by-one)/i.test(text)) return "Off-by-one";
  if (/(null|undefined|optional|maybe undefined|avatar)/i.test(text)) return "Null guard";
  if (/(stale closure|latest value|effect|dependency array)/i.test(text)) return "Stale closure";
  if (/(overlay|z-index|stacking context|pointer events|unclickable)/i.test(text))
    return "Stacking context";
  if (/(async|race condition|timing|await|promise)/i.test(text)) return "Async timing";
  return undefined;
}

export function formatLessonQualityFeedback(result: LessonQualityResult): string[] {
  const lines: string[] = [];
  if (result.warnings.length > 0) {
    lines.push("Quality notices:");
    for (const warning of result.warnings) lines.push(`- ${warning}`);
  }
  if (result.fieldHints.length > 0) {
    if (lines.length > 0) lines.push("");
    lines.push("Suggestions:");
    for (const hint of result.fieldHints) {
      lines.push(
        `- ${hint.field}: ${hint.issue} ${hint.suggestion}${hint.autofill ? ` Autofill: ${hint.autofill}` : ""}`,
      );
    }
  }
  return lines;
}

export function validateLessonInput(value: unknown): LessonInput {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new Error("Invalid lesson: expected a JSON object.");
  }

  const input = value as Record<string, unknown>;
  const tool = input.tool ?? "manual";
  if (typeof tool !== "string" || tool.trim() === "") {
    throw new Error("Invalid lesson: tool must be a non-empty string.");
  }

  const understanding = input.understanding ?? "unknown";
  if (typeof understanding !== "string" || !UNDERSTANDING.has(understanding as Understanding)) {
    throw new Error(
      "Invalid lesson: understanding must be understood, partial, copied_blindly, or unknown.",
    );
  }

  if (!Array.isArray(input.reviewQuestions) || input.reviewQuestions.length === 0) {
    throw new Error("Invalid lesson: at least one review question is required.");
  }

  const reviewQuestions = input.reviewQuestions.map((item, index) => {
    if (!item || typeof item !== "object" || Array.isArray(item)) {
      throw new Error(`Invalid lesson: reviewQuestions[${index}] must be an object.`);
    }
    const question = item as Record<string, unknown>;
    return {
      question: requiredString(question.question, `reviewQuestions[${index}].question`),
      expectedAnswer: requiredString(
        question.expectedAnswer,
        `reviewQuestions[${index}].expectedAnswer`,
      ),
    };
  });

  const nextReviewAt = input.nextReviewAt;
  if (
    nextReviewAt !== undefined &&
    (typeof nextReviewAt !== "string" || Number.isNaN(Date.parse(nextReviewAt)))
  ) {
    throw new Error("Invalid lesson: nextReviewAt must be a valid date.");
  }

  const codeExample = typeof input.codeExample === "string" ? input.codeExample.trim() : undefined;
  const badCodeExample =
    typeof input.badCodeExample === "string" ? input.badCodeExample.trim() : undefined;
  const goodCodeExample =
    typeof input.goodCodeExample === "string" ? input.goodCodeExample.trim() : undefined;

  if (codeExample) assertRealLineBreaks(codeExample, "codeExample");
  if (badCodeExample) assertRealLineBreaks(badCodeExample, "badCodeExample");
  if (goodCodeExample) assertRealLineBreaks(goodCodeExample, "goodCodeExample");

  return {
    tool: tool.trim(),
    projectPath: typeof input.projectPath === "string" ? input.projectPath : undefined,
    title: requiredString(input.title, "title"),
    originalPrompt: typeof input.originalPrompt === "string" ? input.originalPrompt.trim() : "",
    problem: requiredString(input.problem, "problem"),
    mistake: requiredString(input.mistake, "mistake"),
    rootCause: requiredString(input.rootCause, "rootCause"),
    fixSummary: requiredString(input.fixSummary, "fixSummary"),
    context: boundedOptionalString(input.context, "context"),
    conceptExplanation: boundedOptionalString(input.conceptExplanation, "conceptExplanation"),
    howToSpot: boundedOptionalString(input.howToSpot, "howToSpot"),
    relatedPitfalls: boundedOptionalString(input.relatedPitfalls, "relatedPitfalls"),
    takeaway: requiredString(input.takeaway, "takeaway"),
    mistakePattern:
      typeof input.mistakePattern === "string" ? input.mistakePattern.trim() : undefined,
    whenNotApplicable: requiredString(input.whenNotApplicable, "whenNotApplicable"),
    concepts: stringArray(input.concepts, "concepts", true),
    filesChanged: stringArray(input.filesChanged, "filesChanged"),
    codeExample,
    badCodeExample,
    goodCodeExample,
    codeExplanation:
      typeof input.codeExplanation === "string" ? input.codeExplanation.trim() : undefined,
    practiceTask: typeof input.practiceTask === "string" ? input.practiceTask.trim() : undefined,
    reviewQuestions,
    understanding: understanding as Understanding,
    nextReviewAt,
    sourceDiff: typeof input.sourceDiff === "string" ? input.sourceDiff : undefined,
    tags: parseTags(input.tags),
    supersedesLessonId:
      typeof input.supersedesLessonId === "string" && input.supersedesLessonId.trim()
        ? input.supersedesLessonId.trim()
        : undefined,
    supersedeReason:
      typeof input.supersedeReason === "string" ? input.supersedeReason.trim() : undefined,
  };
}
