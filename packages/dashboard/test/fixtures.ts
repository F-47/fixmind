import type { DashboardData, DashboardLesson } from "@/lib/types";

let sequence = 0;

export function makeLesson(overrides: Partial<DashboardLesson> = {}): DashboardLesson {
  sequence += 1;
  const id = overrides.id ?? `lesson-${sequence}`;
  return {
    id,
    createdAt: "2026-06-01T00:00:00.000Z",
    updatedAt: "2026-06-01T00:00:00.000Z",
    tool: "claude-code",
    projectPath: "/project",
    title: `Lesson ${id}`,
    originalPrompt: "",
    problem: `Problem for ${id}`,
    mistake: `Mistake for ${id}`,
    rootCause: `Root cause for ${id}`,
    fixSummary: `Fix summary for ${id}`,
    takeaway: `Takeaway for ${id}`,
    concepts: [],
    filesChanged: [],
    tags: [],
    reviewQuestions: [
      {
        id: `${id}-q1`,
        question: `Question for ${id}?`,
        expectedAnswer: `Answer number ${sequence} about ${id}`,
        status: "unanswered",
      },
    ],
    understanding: "unknown",
    nextReviewAt: "2026-06-02T00:00:00.000Z",
    reviewCount: 0,
    status: "active",
    displayTakeaway: `Takeaway for ${id}`,
    displayPattern: overrides.mistakePattern ?? "General debugging",
    repeatOf: [],
    ...overrides,
  };
}

export function makeData(
  lessons: DashboardLesson[],
  options: { due?: DashboardLesson[]; reviewedToday?: number; dailyLimit?: number } = {},
): DashboardData {
  const due = options.due ?? lessons;
  const dailyLimit = options.dailyLimit ?? 20;
  const reviewedToday = options.reviewedToday ?? 0;
  const emptyInsights = {
    periodDays: 30,
    recentLessons: 0,
    topMistakePatterns: [],
    forgottenConcepts: [],
    recurringFiles: [],
    recurringTools: [],
  };
  return {
    lessons,
    due,
    models: [],
    topics: [],
    patterns: [],
    insights: emptyInsights,
    weeklyDigest: { ...emptyInsights, periodDays: 7 },
    progress: { lessonsPerWeek: [], understandingByWeek: [] },
    review: {
      reviewedToday,
      dailyLimit,
      remainingToday: Math.max(0, dailyLimit - reviewedToday),
    },
    summary: {
      total: lessons.length,
      due: due.length,
      learning: lessons.length,
      understood: 0,
      memoryReady: 0,
    },
  };
}
