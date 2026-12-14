import { ArrowLeft } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { PracticeEmptyState } from "@/components/practice/PracticeEmptyState";
import { PracticeModeSelector } from "@/components/practice/PracticeModeSelector";
import { PracticePromptCard } from "@/components/practice/PracticePromptCard";
import { PracticeRelatedLessons } from "@/components/practice/PracticeRelatedLessons";
import { PracticeSessionComplete } from "@/components/practice/PracticeSessionComplete";
import { useDashboardData } from "@/hooks/useDashboardData";
import { usePracticeCard } from "@/hooks/usePracticeCard";
import { buildPracticeCard, getPracticeLessons } from "@/lib/practice";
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
      const initialIds = getPracticeLessons(data).map((lesson) => lesson.id);
      setSessionLessonIds(initialIds);
      setSessionTotal(initialIds.length);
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
  const progress =
    sessionTotal === 0 || sessionLessonIds.length === 0
      ? 0
      : sessionTotal - sessionLessonIds.length + 1;

  const practice = usePracticeCard(card, submitReview, () =>
    setSessionLessonIds((current) => current.slice(1)),
  );

  if (!data) {
    return (
      <main className="grid min-h-[60vh] place-items-center px-4 py-10 text-lg text-muted sm:px-6 lg:px-8">
        {error || "Loading practice mode..."}
      </main>
    );
  }

  if (sessionLoading) {
    return (
      <main className="grid min-h-[60vh] place-items-center px-4 py-10 text-lg text-muted sm:px-6 lg:px-8">
        Preparing a new practice session...
      </main>
    );
  }

  const sessionFinished = sessionTotal > 0 && sessionLessonIds.length === 0;

  if (sessionFinished) {
    return (
      <PracticeSessionComplete
        sessionTotal={sessionTotal}
        onPracticeAgain={() => {
          setMode("mixed");
          startNewSession();
        }}
      />
    );
  }

  if (!card) {
    return <PracticeEmptyState onBack={() => navigate("/")} />;
  }

  return (
    <main className="mx-auto flex min-h-screen w-full max-w-7xl flex-col gap-8 px-4 py-8 sm:px-6 lg:px-8">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-6">
          <button
            type="button"
            className="inline-flex items-center gap-2 font-mono text-[10px] uppercase tracking-[.18em] text-muted transition hover:text-ink"
            onClick={() => navigate("/")}
          >
            <ArrowLeft className="size-3.5" />
            Back to dashboard
          </button>
          <div className="space-y-3">
            <h1 className="text-2xl font-semibold tracking-tight">
              Quick practice from your due lessons
            </h1>
            <p className="max-w-2xl text-sm leading-relaxed text-muted">
              Pick an answer, review the feedback, then move on. MCQ shows right or wrong instantly,
              while free response lets you think it through first.
            </p>
            <div className="flex flex-wrap items-center gap-2">
              <span className="border border-line px-2 py-0.5 font-mono text-[10px] text-ink">
                Practice mode
              </span>
            </div>
          </div>
        </div>

        <PracticeModeSelector mode={mode} onModeChange={setMode} />
      </header>

      <div className="space-y-6">
        <PracticePromptCard
          card={card}
          progress={{ current: progress, total: sessionTotal }}
          practice={practice}
        />

        <PracticeRelatedLessons
          matches={relatedLessons}
          onOpenLesson={(lessonId) => navigate(`/lessons/${encodeURIComponent(lessonId)}`)}
        />
      </div>
    </main>
  );
}
