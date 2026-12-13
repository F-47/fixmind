import { normalizeOption, overlapCount, significantWords } from "./practice-text";
import type { DashboardLesson } from "./types";

export interface ScoredDistractor {
  candidate: DashboardLesson;
  answer: string;
  score: number;
  reasons: string[];
}

export function scoreDistractorCandidates(
  correctAnswer: string,
  lesson: DashboardLesson,
  lessons: DashboardLesson[],
): ScoredDistractor[] {
  const correct = normalizeOption(correctAnswer);
  const correctWords = significantWords(correctAnswer);

  const scored = lessons
    .filter((candidate) => candidate.id !== lesson.id && candidate.status === "active")
    .flatMap((candidate) =>
      candidate.reviewQuestions.map((question) => ({
        candidate,
        answer: candidateAnswer(candidate, question.expectedAnswer),
      })),
    )
    .filter(({ answer }) => Boolean(answer))
    .map(({ candidate, answer }) => {
      const normalized = normalizeOption(answer);
      if (!normalized || normalized === correct) return null;

      const scoring = scoreLessonAffinity(lesson, candidate);
      const answerScore = scoreAnswerAffinity(correctAnswer, answer);
      const overlapWithCorrect = overlapCount(correctWords, significantWords(answer));
      const score = scoring + answerScore + overlapWithCorrect * 6;
      return {
        candidate,
        answer: answer.trim(),
        score,
        reasons: buildDistractorReasons(lesson, candidate, correctAnswer, answer),
      };
    })
    .filter((item): item is ScoredDistractor => item !== null)
    .filter((item, index, items) => {
      const normalized = normalizeOption(item.answer);
      return (
        items.findIndex((candidate) => normalizeOption(candidate.answer) === normalized) === index
      );
    });

  return scored.sort((a, b) => b.score - a.score || a.answer.localeCompare(b.answer));
}

function candidateAnswer(lesson: DashboardLesson, fallback: string): string {
  return (
    lesson.reviewQuestions[0]?.expectedAnswer?.trim() ||
    lesson.takeaway?.trim() ||
    lesson.fixSummary.trim() ||
    fallback.trim()
  );
}

function scoreLessonAffinity(current: DashboardLesson, candidate: DashboardLesson): number {
  let score = 0;
  if (
    normalizeOption(candidate.mistakePattern ?? "") ===
    normalizeOption(current.mistakePattern ?? "")
  )
    score += 60;
  score += sharedConcepts(current.concepts, candidate.concepts) * 20;
  if (candidate.tool === current.tool) score += 5;
  score += sharedFileFamilies(current.filesChanged, candidate.filesChanged) * 12;
  score += sharedWords(current.title, candidate.title) * 4;
  return score;
}

function scoreAnswerAffinity(correctAnswer: string, candidateAnswerText: string): number {
  const correctWords = significantWords(correctAnswer);
  const candidateWords = significantWords(candidateAnswerText);
  const wordOverlap = overlapCount(correctWords, candidateWords);
  const lengthGap = Math.abs(correctWords.size - candidateWords.size);
  let score = wordOverlap * 8;
  if (lengthGap <= 2) score += 8;
  else if (lengthGap <= 4) score += 4;
  return score;
}

function lessonFamilyFromText(value: string): Set<string> {
  const normalized = value.toLowerCase().replace(/\\/g, "/").trim();
  if (!normalized) return new Set();
  const parts = normalized.split("/").filter(Boolean);
  const family = new Set<string>([normalized]);
  if (parts.length > 1) {
    family.add(parts.slice(0, -1).join("/"));
    family.add(parts[0]);
  }
  const extension = parts.at(-1)?.split(".").at(-1);
  if (extension) family.add(`.${extension}`);
  return family;
}

function buildDistractorReasons(
  current: DashboardLesson,
  candidate: DashboardLesson,
  correctAnswer: string,
  candidateAnswerText: string,
): string[] {
  const reasons: string[] = [];
  if (
    normalizeOption(candidate.mistakePattern ?? "") ===
    normalizeOption(current.mistakePattern ?? "")
  ) {
    reasons.push("same mistakePattern");
  }

  for (const concept of sharedValues(current.concepts, candidate.concepts)) {
    reasons.push(`shared concept: ${concept}`);
  }

  for (const family of sharedFileFamiliesList(current.filesChanged, candidate.filesChanged)) {
    reasons.push(`shared file family: ${family}`);
  }

  if (candidate.tool === current.tool) {
    reasons.push(`same tool: ${candidate.tool}`);
  }

  const answerOverlap = sharedValues(
    [...significantWords(correctAnswer)],
    [...significantWords(candidateAnswerText)],
  );
  for (const word of answerOverlap.slice(0, 2)) {
    reasons.push(`shared answer word: ${word}`);
  }

  return reasons.length > 0 ? reasons : ["nearby lesson answer"];
}

function sharedConcepts(left: string[], right: string[]): number {
  return sharedValues(left, right).length;
}

function sharedFileFamilies(left: string[], right: string[]): number {
  return sharedFileFamiliesList(left, right).length;
}

function sharedWords(left: string, right: string): number {
  return overlapCount(significantWords(left), significantWords(right));
}

function sharedValues(left: string[], right: string[]): string[] {
  const normalizedLeft = new Set(left.map((item) => item.trim().toLowerCase()).filter(Boolean));
  const seen = new Set<string>();
  const shared: string[] = [];
  for (const item of right.map((value) => value.trim()).filter(Boolean)) {
    const normalized = item.toLowerCase();
    if (!normalizedLeft.has(normalized) || seen.has(normalized)) continue;
    seen.add(normalized);
    shared.push(item);
  }
  return shared;
}

function sharedFileFamiliesList(left: string[], right: string[]): string[] {
  const leftFamilies = new Set(left.flatMap((file) => Array.from(lessonFamilyFromText(file))));
  const seen = new Set<string>();
  const shared: string[] = [];
  for (const family of right.flatMap((file) => Array.from(lessonFamilyFromText(file)))) {
    if (!leftFamilies.has(family) || seen.has(family)) continue;
    seen.add(family);
    shared.push(family);
  }
  return shared;
}
