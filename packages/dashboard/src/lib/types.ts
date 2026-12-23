export type Understanding = "understood" | "partial" | "copied_blindly" | "unknown";
export type PracticeMode = "free" | "mcq" | "mixed";

export interface Tag {
  name: string;
  url?: string;
}

export interface ReviewQuestion {
  id: string;
  question: string;
  expectedAnswer: string;
  userAnswer?: string;
  status: "unanswered" | "answered" | "skipped";
}

export interface DashboardLesson {
  id: string;
  createdAt: string;
  updatedAt: string;
  tool: string;
  projectPath: string;
  title: string;
  originalPrompt: string;
  problem: string;
  mistake: string;
  rootCause: string;
  fixSummary: string;
  context?: string;
  conceptExplanation?: string;
  howToSpot?: string;
  relatedPitfalls?: string;
  takeaway?: string;
  mistakePattern?: string;
  whenNotApplicable?: string;
  concepts: string[];
  filesChanged: string[];
  tags: Tag[];
  codeExample?: string;
  badCodeExample?: string;
  goodCodeExample?: string;
  codeExplanation?: string;
  reviewQuestions: ReviewQuestion[];
  understanding: Understanding;
  nextReviewAt: string;
  reviewCount: number;
  status: "active" | "superseded";
  displayTakeaway: string;
  displayPattern: string;
  repeatOf: string[];
}

export interface DailyReview {
  reviewedToday: number;
  dailyLimit: number;
  remainingToday: number;
}

export interface BacklogSpread {
  changes: Array<{ id: string; nextReviewAt: string }>;
  days: number;
}

export interface RankedItem {
  name: string;
  count: number;
}
export interface LearningInsights {
  periodDays: number;
  recentLessons: number;
  topMistakePatterns: RankedItem[];
  forgottenConcepts: RankedItem[];
  recurringFiles: RankedItem[];
  recurringTools: RankedItem[];
}

export interface WeeklyCount {
  weekStart: string;
  count: number;
}
export interface UnderstandingBreakdown {
  weekStart: string;
  understood: number;
  partial: number;
  copied_blindly: number;
  unknown: number;
}
export interface ProgressData {
  lessonsPerWeek: WeeklyCount[];
  understandingByWeek: UnderstandingBreakdown[];
}

export interface DashboardData {
  lessons: DashboardLesson[];
  due: DashboardLesson[];
  models: RankedItem[];
  topics: RankedItem[];
  patterns: RankedItem[];
  insights: LearningInsights;
  weeklyDigest: LearningInsights;
  progress: ProgressData;
  review: DailyReview;
  summary: {
    total: number;
    due: number;
    learning: number;
    understood: number;
    memoryReady: number;
  };
}

export interface SyncMeta {
  loggedIn: boolean;
  syncEnabled: boolean;
  needsReauth?: boolean;
  email?: string;
  lastPushedAt?: string;
  lastPulledAt?: string;
  lastSuccessfulSyncAt?: string;
  lastSyncError?: string;
  checkError?: string;
  pendingPushCount: number;
  health: SyncHealth;
}

export type SyncHealthState =
  | "local_only"
  | "needs_reauth"
  | "unavailable"
  | "unsynced_changes"
  | "up_to_date";

export interface SyncHealth {
  state: SyncHealthState;
  reason?: string;
  nextAction: string;
}
