import { type ScoredDistractor, scoreDistractorCandidates } from "./practice-distractors";
import { normalizeOption, overlapCount, significantWords } from "./practice-text";
import type { DashboardData, DashboardLesson, PracticeMode, ReviewQuestion } from "./types";

const MIN_DISTRACTOR_SCORE = 35;

export interface PracticeCard {
  lesson: DashboardLesson;
  question: ReviewQuestion;
  options: string[];
  mode: Exclude<PracticeMode, "mixed">;
  prompt: string;
  mcqDebug?: {
    generatedAt: string;
    acceptedCandidates: McqCandidateDebug[];
    rejectedCandidates: McqCandidateDebug[];
    fallbackReasons: McqFallbackReason[];
    distractors: McqDistractorDebug[];
  };
}

interface McqDistractorDebug {
  answer: string;
  score: number;
  reasons: string[];
}

interface McqCandidateDebug extends McqDistractorDebug {}

type McqFallbackReason =
  | "no_correct_answer"
  | "not_enough_candidates"
  | "below_adaptive_floor"
  | "below_relative_cutoff";

export function getPracticeLessons(data: DashboardData): DashboardLesson[] {
  return [...data.due].sort(byDueDate);
}

export function buildPracticeCard(
  lesson: DashboardLesson,
  lessons: DashboardLesson[],
  mode: PracticeMode,
): PracticeCard {
  const question = lesson.reviewQuestions[0] ?? {
    id: `${lesson.id}:practice`,
    question: lesson.title,
    expectedAnswer: lesson.takeaway ?? lesson.fixSummary,
    status: "unanswered" as const,
  };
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
    mcqDebug: mcq ?? undefined,
  };
}

export function buildMultipleChoiceOptions(
  correctAnswer: string,
  lesson: DashboardLesson,
  lessons: DashboardLesson[],
  maxOptions = 4,
): {
  options: string[];
  distractors: McqDistractorDebug[];
  generatedAt: string;
  acceptedCandidates: McqCandidateDebug[];
  rejectedCandidates: McqCandidateDebug[];
  fallbackReasons: McqFallbackReason[];
} {
  const correct = normalizeOption(correctAnswer);
  const generatedAt = new Date().toISOString();
  if (!correct) {
    return {
      options: [],
      distractors: [],
      generatedAt,
      acceptedCandidates: [],
      rejectedCandidates: [],
      fallbackReasons: ["no_correct_answer"],
    };
  }

  const scoredCandidates = scoreDistractorCandidates(correctAnswer, lesson, lessons);
  const adaptiveFloor = getAdaptiveDistractorFloor(lessons.length);
  const bestScore = scoredCandidates[0]?.score ?? 0;
  const acceptedCandidates = scoredCandidates.filter((candidate) => {
    const passesFloor = candidate.score >= adaptiveFloor;
    const passesRelative = bestScore === 0 || candidate.score >= bestScore * 0.7;
    return passesFloor && passesRelative;
  });
  const rejectedCandidates = scoredCandidates.filter(
    (candidate) => !acceptedCandidates.includes(candidate),
  );
  const distractors = acceptedCandidates.slice(0, Math.max(0, maxOptions - 1));
  const fallbackReasons =
    distractors.length < 2
      ? buildFallbackReasons(scoredCandidates, acceptedCandidates, adaptiveFloor, bestScore)
      : [];

  if (distractors.length < 2) {
    return {
      options: [],
      distractors: [],
      generatedAt,
      acceptedCandidates: acceptedCandidates.map(({ answer, score, reasons }) => ({
        answer,
        score,
        reasons,
      })),
      rejectedCandidates: rejectedCandidates.map(({ answer, score, reasons }) => ({
        answer,
        score,
        reasons,
      })),
      fallbackReasons,
    };
  }

  const options = stableShuffle(
    [correctAnswer.trim(), ...distractors.map((candidate) => candidate.answer)],
    `${lesson.id}:${correctAnswer}`,
  );
  return {
    options,
    distractors: distractors.map(({ answer, score, reasons }) => ({ answer, score, reasons })),
    generatedAt,
    acceptedCandidates: acceptedCandidates.map(({ answer, score, reasons }) => ({
      answer,
      score,
      reasons,
    })),
    rejectedCandidates: rejectedCandidates.map(({ answer, score, reasons }) => ({
      answer,
      score,
      reasons,
    })),
    fallbackReasons,
  };
}

export function scorePracticeResult(
  selectedAnswer: string,
  correctAnswer: string,
): "understood" | "partial" | "copied_blindly" {
  const normalizedSelected = normalizeOption(selectedAnswer);
  const normalizedCorrect = normalizeOption(correctAnswer);
  if (!normalizedSelected) return "copied_blindly";
  if (normalizedSelected === normalizedCorrect) return "understood";
  if (overlapCount(significantWords(normalizedSelected), significantWords(normalizedCorrect)) >= 2)
    return "partial";
  return "copied_blindly";
}

function byDueDate(a: DashboardLesson, b: DashboardLesson): number {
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

function buildFallbackReasons(
  scoredCandidates: ScoredDistractor[],
  acceptedCandidates: ScoredDistractor[],
  adaptiveFloor: number,
  bestScore: number,
): McqFallbackReason[] {
  if (scoredCandidates.length === 0) return ["not_enough_candidates"];

  const reasons: McqFallbackReason[] = [];
  const relativeCutoff = bestScore > 0 ? bestScore * 0.7 : 0;

  if (scoredCandidates.some((candidate) => candidate.score < adaptiveFloor)) {
    reasons.push("below_adaptive_floor");
  }

  if (bestScore > 0 && scoredCandidates.some((candidate) => candidate.score < relativeCutoff)) {
    reasons.push("below_relative_cutoff");
  }

  if (acceptedCandidates.length < 2) reasons.push("not_enough_candidates");

  return [...new Set(reasons)];
}

function getAdaptiveDistractorFloor(lessonCount: number): number {
  if (lessonCount < 20) return 25;
  if (lessonCount < 50) return 30;
  return MIN_DISTRACTOR_SCORE;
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
