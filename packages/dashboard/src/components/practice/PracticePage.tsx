import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { PracticeDailyGoal } from "@/components/practice/PracticeDailyGoal";
import { PracticeEmptyState } from "@/components/practice/PracticeEmptyState";
import { PracticeModeSelector } from "@/components/practice/PracticeModeSelector";
import { PracticePromptCard } from "@/components/practice/PracticePromptCard";
import { PracticeSessionComplete } from "@/components/practice/PracticeSessionComplete";
import { pageMain, pageTitle } from "@/components/shared/layoutStyles";
import { PageLoading } from "@/components/shared/PageLoading";
import { RelatedLessons } from "@/components/shared/RelatedLessons";
import { useDashboardData } from "@/hooks/useDashboardData";
import { usePracticeCard } from "@/hooks/usePracticeCard";
import {
  buildPracticeCard,
  getPracticeLessons,
  hasMultipleChoiceLesson,
  multipleChoiceLessons,
} from "@/lib/practice";
import { findProactiveMemoryMatches } from "@/lib/proactive-memory";
import type { PracticeMode } from "@/lib/types";

export function PracticePage() {
  const { data, error, loadDashboardData, submitReview } = useDashboardData();
  const navigate = useNavigate();
  const [mode, setMode] = useState<PracticeMode>("mixed");
  const [sessionLessonIds, setSessionLessonIds] = useState<string[]>([]);
  const [sessionTotal, setSessionTotal] = useState(0);
  const [sessionLoading, setSessionLoading] = useState(false);
  const [sessionSeed, setSessionSeed] = useState(0);
  const [sessionCut, setSessionCut] = useState(false);
  const [extraAllowance, setExtraAllowance] = useState(0);
  const startingSession = useRef(true);

  const startNewSession = useCallback(() => {
    startingSession.current = true;
    setSessionLessonIds([]);
    setSessionTotal(0);
    setSessionLoading(true);
    setSessionSeed((value) => value + 1);
  }, []);

  useEffect(() => {
    if (!data) {
      void loadDashboardData();
    }
  }, [data, loadDashboardData]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: switching practice modes starts a new session
  useEffect(() => {
    startNewSession();
  }, [mode]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: the seed intentionally rebuilds a completed session
  useEffect(() => {
    if (!data) return;

    if (startingSession.current) {
      startingSession.current = false;
      const dueLessons = getPracticeLessons(data);
      const eligibleIds = (
        mode === "mcq" ? multipleChoiceLessons(dueLessons, data.lessons) : dueLessons
      ).map((lesson) => lesson.id);
      const { dailyLimit, reviewedToday } = data.review;
      const quota = Math.max(0, dailyLimit + extraAllowance - reviewedToday);
      const initialIds = eligibleIds.slice(0, quota);
      setSessionLessonIds(initialIds);
      setSessionTotal(initialIds.length);
      setSessionCut(initialIds.length < eligibleIds.length);
    } else {
      const availableIds = new Set(data.lessons.map((lesson) => lesson.id));
      setSessionLessonIds((current) => {
        const nextIds = current.filter((id) => availableIds.has(id));
        return nextIds.length === current.length ? current : nextIds;
      });
    }
    setSessionLoading(false);
  }, [data, sessionSeed]);

  const currentLesson = useMemo(
    () =>
      data && sessionLessonIds.length > 0
        ? (data.lessons.find((lesson) => lesson.id === sessionLessonIds[0]) ?? null)
        : null,
    [data, sessionLessonIds],
  );
  // biome-ignore lint/correctness/useExhaustiveDependencies: a card keeps its question type while shown, even after saving its review reloads the data
  const card = useMemo(
    () => (data && currentLesson ? buildPracticeCard(currentLesson, data.lessons, mode) : null),
    [currentLesson?.id, mode],
  );
  const relatedLessons = useMemo(
    () => (data && currentLesson ? findProactiveMemoryMatches(currentLesson, data.lessons) : []),
    [data, currentLesson],
  );
  const canUseMultipleChoice = useMemo(
    () => (data ? hasMultipleChoiceLesson(data.due, data.lessons) : false),
    [data],
  );
  const progress =
    sessionTotal === 0 || sessionLessonIds.length === 0
      ? 0
      : sessionTotal - sessionLessonIds.length + 1;

  const practice = usePracticeCard(card, submitReview, () =>
    setSessionLessonIds((current) => current.slice(1)),
  );

  if (!data) {
    return <PageLoading message={error || "Loading practice..."} />;
  }

  if (sessionLoading) {
    return <PageLoading message="Preparing your questions..." />;
  }

  const sessionFinished = sessionTotal > 0 && sessionLessonIds.length === 0;

  if (sessionCut && (sessionTotal === 0 || sessionFinished) && data.due.length > 0) {
    return (
      <PracticeDailyGoal
        finishedNow={sessionTotal}
        dailyLimit={data.review.dailyLimit}
        stillDue={data.due.length}
        onKeepGoing={() => {
          setExtraAllowance((current) => current + data.review.dailyLimit);
          startNewSession();
        }}
      />
    );
  }

  if (sessionFinished) {
    return (
      <PracticeSessionComplete
        sessionTotal={sessionTotal}
        onPracticeAgain={() => {
          setExtraAllowance(0);
          setMode("mixed");
          startNewSession();
        }}
      />
    );
  }

  if (!card) {
    return <PracticeEmptyState />;
  }

  return (
    <main className={pageMain}>
      <header className="flex flex-wrap items-center justify-between gap-4">
        <h1 className={pageTitle}>Practice</h1>
        <PracticeModeSelector
          mode={mode}
          canUseMultipleChoice={canUseMultipleChoice}
          onModeChange={setMode}
        />
      </header>

      <div className="mt-6 grid gap-6">
        <PracticePromptCard
          card={card}
          progress={{ current: progress, total: sessionTotal }}
          practice={practice}
        />
        {practice.revealed && (
          <RelatedLessons
            matches={relatedLessons}
            onOpenLesson={(lessonId) => navigate(`/lessons/${encodeURIComponent(lessonId)}`)}
          />
        )}
      </div>
    </main>
  );
}
