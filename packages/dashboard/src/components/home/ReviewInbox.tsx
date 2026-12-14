import { ArrowRight, ChevronDown, Clock3 } from "lucide-react";
import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { cn } from "@/components/shared/cn";
import { byDueDate } from "@/lib/practice";
import type { DashboardLesson } from "@/lib/types";

interface Props {
  lessons: DashboardLesson[];
  onOpen(lesson: DashboardLesson, review: boolean): void;
}

const DAY_MS = 24 * 60 * 60 * 1000;
const VISIBLE_LESSONS = 3;

export function ReviewInbox({ lessons, onOpen }: Props) {
  const [showAll, setShowAll] = useState(false);
  const sortedLessons = useMemo(() => [...lessons].sort(byDueDate), [lessons]);
  const visibleLessons = showAll ? sortedLessons : sortedLessons.slice(0, VISIBLE_LESSONS);
  const hasMoreLessons = sortedLessons.length > visibleLessons.length;

  return (
    <section className="rounded-3xl border border-line bg-surface/40 p-4 shadow-[0_24px_80px_-56px_rgba(0,0,0,0.4)] animate-fade-up">
      <div className="flex w-full flex-wrap items-baseline justify-between gap-3">
        <div className="space-y-1">
          <h2 className="text-xl font-semibold tracking-tight">Due lessons</h2>
          <div className="font-mono text-[10px] uppercase tracking-[.22em] text-muted">
            Review inbox
          </div>
        </div>
        <span className="inline-flex items-center gap-1.5 rounded-full border border-warn/25 bg-warn/8 px-3 py-1 font-mono text-[10px] uppercase tracking-[.18em] text-warn">
          <Clock3 className="size-3.5" />
          {sortedLessons.length} due
        </span>
      </div>

      <div className="mt-5 grid gap-2.5">
        {visibleLessons.map((lesson) => {
          const dueInfo = dueSummary(lesson.nextReviewAt);
          return (
            <article
              className="rounded-2xl border border-line bg-page/70 p-3 transition-shadow hover:shadow-[0_20px_60px_-42px_rgba(0,0,0,0.5)]"
              key={lesson.id}
            >
              <div className="flex items-center gap-3">
                <span
                  className={cn(
                    "inline-flex shrink-0 items-center rounded-full border px-2.5 py-1 font-mono text-[10px] uppercase tracking-[.18em]",
                    dueInfo.tone,
                  )}
                >
                  {dueInfo.label}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="truncate font-serif text-[15px] font-semibold tracking-tight">
                    {lesson.title}
                  </div>
                  <div className="truncate font-mono text-[10px] uppercase tracking-[.16em] text-muted">
                    {lesson.displayPattern}
                  </div>
                </div>
                <button
                  type="button"
                  className="inline-flex shrink-0 cursor-pointer items-center gap-2 border-0 bg-accent px-3 py-2 font-mono text-[10px] font-bold uppercase tracking-[.18em] text-page transition hover:translate-y-[-1px]"
                  onClick={() => onOpen(lesson, true)}
                >
                  Review
                  <ArrowRight className="size-3.5" />
                </button>
              </div>
            </article>
          );
        })}
      </div>
      {hasMoreLessons || showAll ? (
        <button
          type="button"
          className="mt-4 inline-flex items-center gap-2 rounded-full border border-line bg-page px-3 py-2 font-mono text-[10px] uppercase tracking-[.18em] text-muted transition hover:border-accent/40 hover:text-ink"
          onClick={() => setShowAll((current) => !current)}
        >
          <ChevronDown className={cn("size-3.5 transition-transform", showAll && "rotate-180")} />
          {showAll ? "Show fewer" : `Show ${sortedLessons.length - visibleLessons.length} more`}
        </button>
      ) : null}
      <Link
        to="/practice"
        className="group mt-4 flex w-full items-stretch justify-between gap-4 rounded-2xl border border-accent/30 bg-gradient-to-r from-accent/10 via-surface-2 to-surface-2 p-4 shadow-[0_14px_40px_-28px_rgba(0,0,0,0.65)] transition hover:-translate-y-0.5 hover:border-accent/50 hover:shadow-[0_18px_45px_-26px_rgba(0,0,0,0.75)]"
      >
        <span className="min-w-0 flex-1 space-y-2 text-left">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-mono text-[10px] uppercase tracking-[.24em] text-muted">
              Practice mode
            </span>
            <span className="rounded-full border border-line bg-page px-2.5 py-1 font-mono text-[10px] uppercase tracking-[.18em] text-muted">
              Due lessons
            </span>
          </div>
          <span className="block text-base font-medium tracking-tight text-ink">
            Start a short drill from the lessons waiting in your inbox
          </span>
          <span className="block max-w-lg text-sm leading-relaxed text-muted">
            Practice uses the same due queue, so it appears and disappears with the review inbox.
          </span>
        </span>
        <span className="inline-flex shrink-0 self-center cursor-pointer items-center gap-2 border-0 bg-accent px-4 py-2.5 font-mono text-[11px] font-bold uppercase tracking-[.2em] text-page transition hover:translate-y-[-1px]">
          Start now
          <ArrowRight className="size-3.5" />
        </span>
      </Link>
    </section>
  );
}

function dueSummary(nextReviewAt: string): { label: string; tone: string } {
  const dueDate = new Date(nextReviewAt);
  const now = new Date();
  const dueDay = Date.UTC(dueDate.getUTCFullYear(), dueDate.getUTCMonth(), dueDate.getUTCDate());
  const today = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  const dayDelta = Math.max(0, Math.floor((today - dueDay) / DAY_MS));

  if (dayDelta === 0) {
    return { label: "Due today", tone: "border-warn/25 bg-warn/10 text-warn" };
  }

  return {
    label: dayDelta === 1 ? "Overdue by 1 day" : `Overdue by ${dayDelta} days`,
    tone: "border-danger/25 bg-danger/10 text-danger",
  };
}
