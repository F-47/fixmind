import { normalizeText, overlapCount, significantWords } from "./practice-text";
import type { DashboardLesson } from "./types";

export interface ScoredDistractor {
  candidate: DashboardLesson;
  answer: string;
  score: number;
}

export function scoreDistractorCandidates(
  correctAnswer: string,
  lesson: DashboardLesson,
  lessons: DashboardLesson[],
): ScoredDistractor[] {
  const correctWords = significantWords(correctAnswer);
  const scored: ScoredDistractor[] = [];

  for (const { candidate, answer } of distinctDistractorAnswers(correctAnswer, lesson, lessons)) {
    const answerWords = significantWords(answer);
    const overlap = overlapCount(correctWords, answerWords);
    const score =
      scoreLessonAffinity(lesson, candidate) +
      scoreAnswerAffinity(overlap, correctWords, answerWords) +
      overlap * 6;
    scored.push({ candidate, answer, score });
  }

  return scored.sort((a, b) => b.score - a.score || a.answer.localeCompare(b.answer));
}

export function hasDistractors(
  correctAnswer: string,
  lesson: DashboardLesson,
  lessons: DashboardLesson[],
  needed: number,
): boolean {
  let found = 0;
  for (const _distractor of distinctDistractorAnswers(correctAnswer, lesson, lessons)) {
    found += 1;
    if (found >= needed) return true;
  }
  return false;
}

function* distinctDistractorAnswers(
  correctAnswer: string,
  lesson: DashboardLesson,
  lessons: DashboardLesson[],
): Generator<{ candidate: DashboardLesson; answer: string }> {
  const seen = new Set<string>([normalizeText(correctAnswer)]);
  for (const candidate of lessons) {
    if (candidate.id === lesson.id || candidate.status !== "active") continue;
    for (const question of candidate.reviewQuestions) {
      const answer = candidateAnswer(candidate, question.expectedAnswer);
      const normalized = normalizeText(answer);
      if (!normalized || seen.has(normalized)) continue;
      seen.add(normalized);
      yield { candidate, answer };
    }
  }
}

function candidateAnswer(lesson: DashboardLesson, questionAnswer: string | undefined): string {
  return questionAnswer?.trim() || lesson.takeaway?.trim() || lesson.fixSummary.trim();
}

function sameMistakePattern(a: DashboardLesson, b: DashboardLesson): boolean {
  const pattern = normalizeText(a.mistakePattern ?? "");
  return pattern !== "" && pattern === normalizeText(b.mistakePattern ?? "");
}

function scoreLessonAffinity(current: DashboardLesson, candidate: DashboardLesson): number {
  let score = 0;
  if (sameMistakePattern(current, candidate)) score += 60;
  score += sharedConcepts(current.concepts, candidate.concepts) * 20;
  if (candidate.tool === current.tool) score += 5;
  score += sharedFileFamilies(current.filesChanged, candidate.filesChanged) * 12;
  score += sharedWords(current.title, candidate.title) * 4;
  return score;
}

function scoreAnswerAffinity(
  wordOverlap: number,
  correctWords: Set<string>,
  candidateWords: Set<string>,
): number {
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
