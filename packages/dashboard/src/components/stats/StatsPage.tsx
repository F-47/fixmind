import {
  Bot,
  Bug,
  CalendarDays,
  ChartColumn,
  CircleDashed,
  type LucideIcon,
  Tags,
} from "lucide-react";
import { type ReactNode, useEffect } from "react";
import { pageMain, pageTitle, panel, sectionTitle } from "@/components/shared/layoutStyles";
import { PageLoading } from "@/components/shared/PageLoading";
import { ProgressChart } from "@/components/stats/ProgressChart";
import { RankList } from "@/components/stats/RankList";
import { useDashboardData } from "@/hooks/useDashboardData";
import { formatToolName } from "@/lib/format";

export function StatsPage() {
  const { data, error, loadDashboardData } = useDashboardData();

  useEffect(() => {
    void loadDashboardData();
  }, [loadDashboardData]);

  if (!data) return <PageLoading message={error || "Loading your stats..."} />;

  const { summary, weeklyDigest } = data;

  if (summary.total === 0) {
    return (
      <main className={pageMain}>
        <h1 className={pageTitle}>Stats</h1>
        <p className="mt-2 text-base text-muted">
          Your progress and recurring mistakes show up here once you save a lesson.
        </p>
      </main>
    );
  }

  return (
    <main className={pageMain}>
      <h1 className={pageTitle}>Stats</h1>
      <p className="mt-1 text-base text-muted">
        {summary.understood} of {summary.total} {summary.total === 1 ? "lesson" : "lessons"}{" "}
        learned. {weeklyDigest.recentLessons} captured or reviewed in the last 7 days.
      </p>

      <section className={`${panel} mt-6`}>
        <h2 className={`${sectionTitle} mb-4`}>
          <ChartColumn className="size-5 text-muted" />
          Lessons per week
        </h2>
        <ProgressChart data={data.progress} />
      </section>

      <div className="mt-6 grid gap-6 sm:grid-cols-2">
        <StatsSection title="Patterns to work on" icon={Bug}>
          <RankList items={data.patterns} filterName="pattern" />
        </StatsSection>
        <StatsSection title="Topics you keep encountering" icon={Tags}>
          <RankList items={data.topics} filterName="concept" />
        </StatsSection>
        {weeklyDigest.topMistakePatterns.length > 0 && (
          <StatsSection title="Top patterns this week" icon={CalendarDays}>
            <RankList items={weeklyDigest.topMistakePatterns} filterName="pattern" />
          </StatsSection>
        )}
        {weeklyDigest.forgottenConcepts.length > 0 && (
          <StatsSection title="Still learning this week" icon={CircleDashed}>
            <RankList items={weeklyDigest.forgottenConcepts} filterName="concept" />
          </StatsSection>
        )}
        {data.models.length > 0 && (
          <StatsSection title="Models" icon={Bot}>
            <RankList items={data.models} filterName="model" formatName={formatToolName} />
          </StatsSection>
        )}
      </div>
    </main>
  );
}

function StatsSection({
  title,
  icon: Icon,
  children,
}: {
  title: string;
  icon: LucideIcon;
  children: ReactNode;
}) {
  return (
    <section className={`${panel} min-w-0`}>
      <h2 className={`${sectionTitle} mb-2`}>
        <Icon className="size-5 text-muted" />
        {title}
      </h2>
      {children}
    </section>
  );
}
