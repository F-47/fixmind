import type { LessonInput } from "../types.js";
import { assessTeachingQuality } from "./teaching-quality.js";
import { normalizeForComparison, overlapRatio, significantWords } from "./text-overlap.js";

const REFACTOR_PATTERN =
  /\b(mov(e|ing|ed)|extract(ed|ing)?|split(ting)?|rename(d|ing)?|refactor(ed|ing)?|reorganiz(e|ed|ing)|relocat(e|ed|ing))\b/i;

const UI_ONLY_PATTERN =
  /\b(css|class ?name|styles?|styling|padding|margins?|colou?rs?|fonts?|spacing|alignment|border-radius|background|hover state|theme colou?r|pixels?|px)\b/gi;

const STYLING_CODE_PATTERN =
  /\b(class|className|style|sx)=["'{]|\bstyled\.|(^|[\s{;])(padding|margin|color|background(-color)?|font-(size|weight|family)|border(-radius)?)(-(top|right|bottom|left))?\s*:\s*[^;\n]+;/im;

const BEHAVIOR_SIGNAL_PATTERN =
  /\b(crash(es|ed|ing)?|error|exception|throws?|thrown|undefined|null|nan|infinite|leak(s|ed|ing)?|race condition|stale|wrong|incorrect|fail(s|ed|ure|ing)?|broke|broken|bug|freeze[sd]?|hangs?|timeout|data loss|security|injection|overflow|deadlock|duplicate|missing|404|500|memory|unresponsive|crashes|unclickable|inaccessible|non-interactive|lost|overwr(ite|ites|ote|itten)|wiped|corrupt(s|ed|ion)?)\b/i;

const GENERIC_PHRASE_PATTERN =
  /\b(the code was wrong|there was a bug|fixed (?:the|a|an) (?:bug|issue|problem)|something was (?:wrong|broken)|made it work|resolved the issue|improved the code|cleaned up the code|general improvement|did ?n't work(?: correctly| properly)?|wasn'?t working|not working (?:correctly|properly)?)\b/i;

const RECALL_ONLY_QUESTION_PATTERN =
  /\b(what did you change|what (?:was|did) the (?:fix|change)|summari[sz]e (?:the|your) fix|describe (?:the|your) (?:fix|change)|what changed|how did you fix (?:it|this|the bug|the issue|the problem)|what was the fix)\b/i;

const PATCH_VERB_PATTERN =
  /^(added|removed|changed|replaced|updated|renamed|set|used|called|wrapped|switched|introduced|deleted|inserted|moved|extracted)\b/i;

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
  errors: string[];
  warnings: string[];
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

  if (!hasBehaviorSignal && readsAsStylingOnly(narrative, input)) {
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

function stylingStem(term: string): string {
  return term
    .toLowerCase()
    .replace(/\s+/g, "")
    .replace("colour", "color")
    .replace(/^styling$/, "style")
    .replace(/s$/, "");
}

function readsAsStylingOnly(narrative: string, input: LessonInput): boolean {
  const stylingTerms = new Set(
    Array.from(narrative.matchAll(UI_ONLY_PATTERN), (match) => stylingStem(match[0])),
  );
  if (stylingTerms.size >= 2) return true;
  if (stylingTerms.size === 0) return false;
  const code = [input.badCodeExample, input.goodCodeExample, input.codeExample]
    .filter(Boolean)
    .join("\n");
  return STYLING_CODE_PATTERN.test(code);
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
  const notices = [...result.errors, ...result.warnings];
  if (notices.length > 0) {
    lines.push("Quality notices:");
    for (const notice of notices) lines.push(`- ${notice}`);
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
