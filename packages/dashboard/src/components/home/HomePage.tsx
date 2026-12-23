import { TriangleAlert } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ActiveFilters } from "@/components/home/ActiveFilters";
import { AdvancedFilters } from "@/components/home/AdvancedFilters";
import { Filters } from "@/components/home/Filters";
import { LessonList } from "@/components/home/LessonList";
import { ReviewInbox } from "@/components/home/ReviewInbox";
import { pageMain, pageTitle } from "@/components/shared/layoutStyles";
import { PageLoading } from "@/components/shared/PageLoading";
import { useDashboardData } from "@/hooks/useDashboardData";
import { useLessonFilters } from "@/hooks/useLessonFilters";
import { formatToolName } from "@/lib/format";
import { filterLessons, hasActiveFilters } from "@/lib/lesson-filters";
import type { DashboardLesson } from "@/lib/types";

const PAGE_SIZE = 12;

export function HomePage() {
  const navigate = useNavigate();
  const { data, error, syncMeta, loadDashboardData, removeLesson } = useDashboardData();
  const { filters, updateFilters } = useLessonFilters();
  const [page, setPage] = useState(1);
  const [advancedFiltersOpen, setAdvancedFiltersOpen] = useState(false);

  useEffect(() => {
    void loadDashboardData();
  }, [loadDashboardData]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: changing any filter invalidates the current page
  useEffect(() => {
    setPage(1);
  }, [filters]);

  const lessonCorpus = data?.lessons ?? [];
  const filteredLessons = useMemo(
    () => filterLessons(lessonCorpus, filters),
    [lessonCorpus, filters],
  );
  const modelFilters = [
    ["all", "All models"],
    ...(data?.models ?? []).map(({ name }): [string, string] => [name, formatToolName(name)]),
  ] as Array<[string, string]>;
  const conceptOptions = useMemo(
    () =>
      [...new Set(lessonCorpus.flatMap((lesson) => lesson.concepts))]
        .map((value) => value.trim())
        .filter(Boolean)
        .sort((a, b) => a.localeCompare(b)),
    [lessonCorpus],
  );
  const patternOptions = useMemo(
    () =>
      [
        ...new Set(
          lessonCorpus.map((lesson) => lesson.mistakePattern?.trim() || lesson.displayPattern),
        ),
      ]
        .filter(Boolean)
        .sort((a, b) => a.localeCompare(b)),
    [lessonCorpus],
  );
  const fileOptions = useMemo(
    () =>
      [...new Set(lessonCorpus.flatMap((lesson) => lesson.filesChanged))]
        .map((value) => value.trim())
        .filter(Boolean)
        .sort((a, b) => a.localeCompare(b)),
    [lessonCorpus],
  );

  if (!data) {
    return <PageLoading message={error || "Loading your lessons..."} />;
  }

  const hasLessons = data.summary.total > 0;
  const hasDueLessons = data.due.length > 0;
  const totalPages = Math.max(1, Math.ceil(filteredLessons.length / PAGE_SIZE));
  const currentPage = Math.min(page, totalPages);
  const pageLessons = filteredLessons.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);
  const isFiltered = hasActiveFilters(filters);

  const openLesson = (lesson: DashboardLesson, review: boolean) =>
    navigate(`/lessons/${encodeURIComponent(lesson.id)}${review ? "?review=1" : ""}`);
  const syncNeedsAttention =
    syncMeta?.health.state === "needs_reauth" || Boolean(syncMeta?.health.reason);
  return (
    <main className={pageMain}>
      <h1 className={pageTitle}>
        Your lessons{" "}
        <span className="font-normal text-muted tabular-nums">{data.summary.total}</span>
      </h1>

      {hasLessons && (
        <div className="mt-4 space-y-3">
          <Filters query={filters.query} onQuery={(value) => updateFilters({ query: value })} />
          <AdvancedFilters
            state={filters}
            onChange={updateFilters}
            options={{
              models: modelFilters,
              concepts: conceptOptions,
              patterns: patternOptions,
              files: fileOptions,
            }}
            open={advancedFiltersOpen}
            onToggleOpen={setAdvancedFiltersOpen}
          />
        </div>
      )}

      {syncNeedsAttention && (
        <p className="mt-6 flex flex-wrap items-center gap-2 text-sm text-warn">
          <TriangleAlert className="size-4" />
          Sync needs your attention.{" "}
          <Link to="/settings" className="underline underline-offset-2">
            Open settings
          </Link>
        </p>
      )}

      {hasDueLessons && !isFiltered && (
        <div className="mt-6">
          <ReviewInbox lessons={data.due} review={data.review} onOpen={openLesson} />
        </div>
      )}

      <ActiveFilters
        filters={filters}
        shown={filteredLessons.length}
        total={data.summary.total}
        onChange={updateFilters}
      />

      {error && (
        <p role="alert" className="mt-6 rounded-lg bg-danger/10 px-4 py-3 text-sm text-danger">
          {error}
        </p>
      )}

      <div className="mt-6">
        <LessonList
          pageLessons={pageLessons}
          query={filters.query}
          hasLessons={hasLessons}
          page={currentPage}
          totalPages={totalPages}
          onPageChange={setPage}
          onOpen={openLesson}
          onDelete={removeLesson}
        />
      </div>
    </main>
  );
}
