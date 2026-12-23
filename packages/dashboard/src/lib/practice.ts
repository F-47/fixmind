import { hasDistractors, scoreDistractorCandidates } from "./practice-distractors";
import { normalizeText, overlapCount, significantWords } from "./practice-text";
import type { DashboardData, DashboardLesson, PracticeMode, ReviewQuestion } from "./types";

const MAX_OPTIONS = 4;
const MIN_DISTRACTORS = 2;

export interface PracticeCard {
  lesson: DashboardLesson;
  question: ReviewQuestion;
  options: string[];
  mode: Exclude<PracticeMode, "mixed">;
  prompt: string;
}

export function getPracticeLessons(data: DashboardData): DashboardLesson[] {
  return [...data.due].sort(byDueDate);
}

export function multipleChoiceLessons(
  candidates: DashboardLesson[],
  lessons: DashboardLesson[],
): DashboardLesson[] {
  return candidates.filter((lesson) => canUseMultipleChoice(lesson, lessons));
}

export function hasMultipleChoiceLesson(
  candidates: DashboardLesson[],
  lessons: DashboardLesson[],
): boolean {
  return candidates.some((lesson) => canUseMultipleChoice(lesson, lessons));
}

function canUseMultipleChoice(lesson: DashboardLesson, lessons: DashboardLesson[]): boolean {
  const correctAnswer = practiceQuestion(lesson).expectedAnswer;
  return (
    Boolean(normalizeText(correctAnswer)) &&
    hasDistractors(correctAnswer, lesson, lessons, MIN_DISTRACTORS)
  );
}

function practiceQuestion(lesson: DashboardLesson): ReviewQuestion {
  return (
    lesson.reviewQuestions[0] ?? {
      id: `${lesson.id}:practice`,
      question: lesson.title,
      expectedAnswer: lesson.takeaway ?? lesson.fixSummary,
      status: "unanswered" as const,
    }
  );
}

export function buildPracticeCard(
  lesson: DashboardLesson,
  lessons: DashboardLesson[],
  mode: PracticeMode,
): PracticeCard {
  const question = practiceQuestion(lesson);
  const resolvedMode = mode === "mixed" ? (lesson.reviewCount % 2 === 0 ? "free" : "mcq") : mode;
  const mcq =
    resolvedMode === "mcq"
      ? buildMultipleChoiceOptions(question.expectedAnswer, lesson, lessons)
      : null;
  const options = mcq?.options ?? [];
  const finalMode = resolvedMode === "mcq" && options.length >= 3 ? "mcq" : "free";

  return {
    lesson,
    question,
    options: finalMode === "mcq" ? options : [],
    mode: finalMode,
    prompt: buildPracticePrompt(lesson, finalMode),
  };
}

export function buildMultipleChoiceOptions(
  correctAnswer: string,
  lesson: DashboardLesson,
  lessons: DashboardLesson[],
): { options: string[] } {
  if (!normalizeText(correctAnswer)) return { options: [] };

  const distractors = scoreDistractorCandidates(correctAnswer, lesson, lessons).slice(
    0,
    MAX_OPTIONS - 1,
  );
  if (distractors.length < MIN_DISTRACTORS) return { options: [] };

  return {
    options: stableShuffle(
      [correctAnswer.trim(), ...distractors.map((candidate) => candidate.answer)],
      `${lesson.id}:${correctAnswer}`,
    ),
  };
}

export function scorePracticeResult(
  selectedAnswer: string,
  correctAnswer: string,
): "understood" | "partial" | "copied_blindly" {
  const normalizedSelected = normalizeText(selectedAnswer);
  const normalizedCorrect = normalizeText(correctAnswer);
  if (!normalizedSelected) return "copied_blindly";
  if (normalizedSelected === normalizedCorrect) return "understood";
  if (overlapCount(significantWords(normalizedSelected), significantWords(normalizedCorrect)) >= 2)
    return "partial";
  return "copied_blindly";
}

export function byDueDate(a: DashboardLesson, b: DashboardLesson): number {
  return (
    Date.parse(a.nextReviewAt) - Date.parse(b.nextReviewAt) ||
    b.reviewCount - a.reviewCount ||
    a.title.localeCompare(b.title)
  );
}

function buildPracticePrompt(
  lesson: DashboardLesson,
  mode: Exclude<PracticeMode, "mixed">,
): string {
  const focus = lesson.mistakePattern?.trim() || lesson.displayPattern || "this lesson";
  if (mode === "mcq") return "Which answer best matches the fix?";
  return `What caused the bug in ${focus}?`;
}

function stableShuffle<T>(items: T[], seed: string): T[] {
  const entries = items.map((item, index) => ({
    item,
    score: hashString(`${seed}:${index}:${String(item)}`),
  }));
  return entries.sort((a, b) => a.score - b.score).map((entry) => entry.item);
}

function hashString(value: string): number {
  let hash = 0;
  for (let index = 0; index < value.length; index += 1) {
    hash = (hash * 31 + value.charCodeAt(index)) | 0;
  }
  return hash >>> 0;
}
