import { Brain, Clock } from "lucide-react";
import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { cn } from "@/components/shared/cn";
import { primaryButton, textButton } from "@/components/shared/controlStyles";
import { useAsyncAction } from "@/hooks/useAsyncAction";
import { useDashboardData } from "@/hooks/useDashboardData";
import { byDueDate } from "@/lib/practice";
import type { DailyReview, DashboardLesson } from "@/lib/types";

interface Props {
  lessons: DashboardLesson[];
  review: DailyReview;
  onOpen(lesson: DashboardLesson, review: boolean): void;
}

const DAY_MS = 24 * 60 * 60 * 1000;

export function ReviewInbox({ lessons, review, onOpen }: Props) {
  const [expanded, setExpanded] = useState(false);
  const sortedLessons = useMemo(() => [...lessons].sort(byDueDate), [lessons]);

  return (
    <section className="rounded-xl border border-line bg-surface px-5 py-4">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3">
        <div className="flex flex-wrap items-baseline gap-x-4">
          <h2 className="flex items-baseline gap-2 text-base font-medium">
            <Clock className="size-4 self-center text-warn" />
            {lessons.length} {lessons.length === 1 ? "lesson" : "lessons"} due for review
          </h2>
          <button
            type="button"
            className={textButton}
            aria-expanded={expanded}
            onClick={() => setExpanded((current) => !current)}
          >
            {expanded ? "Hide" : "Show"}
          </button>
        </div>
        <TodayProgress dueCount={lessons.length} review={review} />
        <Link to="/practice" className={primaryButton}>
          <Brain className="size-4" />
          Start practice
        </Link>
      </div>
      {expanded && (
        <ul className="mt-3 divide-y divide-line border-t border-line">
          {sortedLessons.map((lesson) => {
            const due = dueSummary(lesson.nextReviewAt);
            return (
              <li key={lesson.id}>
                <button
                  type="button"
                  className="flex w-full flex-wrap items-baseline justify-between gap-x-4 gap-y-0.5 py-2.5 text-left text-sm transition-colors hover:text-accent"
                  onClick={() => onOpen(lesson, true)}
                >
                  <span className="font-medium">{lesson.title}</span>
                  <span className={cn("text-[13px]", due.tone)}>{due.label}</span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

function TodayProgress({ dueCount, review }: { dueCount: number; review: DailyReview }) {
  const { spreadDueLessons } = useDashboardData();
  const spreading = useAsyncAction();
  const [result, setResult] = useState("");
  const later = Math.max(0, dueCount - review.remainingToday);
  const days = Math.ceil(later / review.dailyLimit);

  async function spread() {
    const { changes, days: spreadDays } = await spreadDueLessons();
    setResult(
      `Moved ${changes.length} ${changes.length === 1 ? "lesson" : "lessons"} over the next ${spreadDays} ${spreadDays === 1 ? "day" : "days"}.`,
    );
  }

  return (
    <p className="order-last basis-full text-sm text-muted">
      Today: {review.reviewedToday} of {review.dailyLimit} reviewed.
      {result && <span className="ml-2 text-ink">{result}</span>}
      {!result && later > 0 && (
        <button
          type="button"
          className={cn(textButton, "ml-2")}
          disabled={spreading.running}
          onClick={() => void spreading.run(spread)}
        >
          {spreading.running
            ? "Spreading…"
            : `Spread the other ${later} over the next ${days} ${days === 1 ? "day" : "days"}`}
        </button>
      )}
      {spreading.error && <span className="ml-2 text-danger">{spreading.error}</span>}
    </p>
  );
}

function dueSummary(nextReviewAt: string): { label: string; tone: string } {
  const dueDate = new Date(nextReviewAt);
  const now = new Date();
  const dueDay = Date.UTC(dueDate.getUTCFullYear(), dueDate.getUTCMonth(), dueDate.getUTCDate());
  const today = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  const dayDelta = Math.max(0, Math.floor((today - dueDay) / DAY_MS));

  if (dayDelta === 0) return { label: "Due today", tone: "text-warn" };
  return {
    label: dayDelta === 1 ? "1 day overdue" : `${dayDelta} days overdue`,
    tone: "text-danger",
  };
}
