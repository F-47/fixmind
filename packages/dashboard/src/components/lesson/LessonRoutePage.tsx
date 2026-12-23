import { useEffect, useMemo } from "react";
import { useNavigate, useParams, useSearchParams } from "react-router-dom";
import { LessonPage } from "@/components/lesson/LessonPage";
import { BackLink } from "@/components/shared/BackLink";
import { pageMain } from "@/components/shared/layoutStyles";
import { PageLoading } from "@/components/shared/PageLoading";
import { useDashboardData } from "@/hooks/useDashboardData";
import { findProactiveMemoryMatches } from "@/lib/proactive-memory";

export function LessonRoutePage() {
  const { data, error, loadDashboardData, submitReview, removeLesson } = useDashboardData();
  const navigate = useNavigate();
  const { lessonId } = useParams();
  const [searchParams] = useSearchParams();
  const reviewMode = searchParams.get("review") === "1";

  useEffect(() => {
    if (!data) {
      void loadDashboardData();
    }
  }, [data, loadDashboardData]);

  const lesson = useMemo(
    () => data?.lessons.find((item) => item.id === lessonId) ?? null,
    [data, lessonId],
  );
  const earlierLessons = useMemo(() => {
    if (!lesson || !data) return [];
    const byId = new Map(data.lessons.map((item) => [item.id, item]));
    return lesson.repeatOf.flatMap((id) => byId.get(id) ?? []);
  }, [data, lesson]);
  const proactiveMatches = useMemo(
    () => (lesson && data ? findProactiveMemoryMatches(lesson, data.lessons) : []),
    [data, lesson],
  );

  if (!data) {
    return <PageLoading message={error || "Loading lesson..."} />;
  }

  if (!lesson) {
    return (
      <main className={pageMain}>
        <BackLink />
        <h1 className="mt-5 text-3xl font-bold tracking-tight">Lesson not found</h1>
        <p className="mt-2 max-w-[60ch] text-base leading-relaxed text-muted">
          The lesson may have been deleted, or the link no longer points to a valid id.
        </p>
      </main>
    );
  }

  return (
    <main className={pageMain}>
      <LessonPage
        lesson={lesson}
        reviewMode={reviewMode}
        relatedMatches={reviewMode ? [] : proactiveMatches}
        earlierLessons={earlierLessons}
        onOpenLesson={(id) => navigate(`/lessons/${encodeURIComponent(id)}`)}
        onStartReview={() => {
          navigate(`/lessons/${encodeURIComponent(lesson.id)}?review=1`);
        }}
        onSave={async (answers, understanding) => {
          await submitReview(lesson.id, answers, understanding);
          navigate("/", { replace: true });
        }}
        onDelete={async (lessonIdToDelete) => {
          await removeLesson(lessonIdToDelete);
          navigate("/", { replace: true });
        }}
      />
    </main>
  );
}
