import { Link } from "react-router-dom";
import { cn } from "@/components/shared/cn";
import { formatWeek } from "@/lib/format";
import type { ProgressData } from "@/lib/types";

export function ProgressChart({ data }: { data: ProgressData }) {
  const weekly = data.lessonsPerWeek.map((week) => {
    const breakdown = data.understandingByWeek.find((item) => item.weekStart === week.weekStart);
    const learned = breakdown?.understood ?? 0;
    return { ...week, learned, notLearned: week.count - learned };
  });
  const maximum = Math.max(...weekly.map((week) => week.count), 1);

  return (
    <>
      <div className="flex gap-1.5 sm:gap-2">
        {weekly.map((week, index) => {
          const isEdge = index === 0 || index === weekly.length - 1;
          const summary = `Week of ${formatWeek(week.weekStart)}: ${week.learned} learned, ${week.notLearned} not learned`;
          return (
            <Link
              key={week.weekStart}
              to={`/?week=${week.weekStart}`}
              title={summary}
              aria-label={summary}
              className="group min-w-0 flex-1"
            >
              <span className="flex h-44 flex-col justify-end border-b border-line">
                <span className="mb-1 text-center text-xs text-muted tabular-nums group-hover:text-ink">
                  {week.count > 0 && week.count}
                </span>
                <span
                  className="bg-positive transition-opacity group-hover:opacity-80"
                  style={{ height: `${(week.learned / maximum) * 85}%` }}
                />
                <span
                  className="bg-warn transition-opacity group-hover:opacity-80"
                  style={{ height: `${(week.notLearned / maximum) * 85}%` }}
                />
              </span>
              <span
                className={cn(
                  "mt-1.5 block text-center text-xs whitespace-nowrap text-muted",
                  !isEdge && "max-sm:hidden",
                  index === weekly.length - 1 && "max-sm:flex max-sm:justify-end",
                )}
              >
                {formatWeek(week.weekStart)}
              </span>
            </Link>
          );
        })}
      </div>
      <div className="mt-4 flex flex-wrap gap-4 text-[13px] text-muted">
        <span className="flex items-center gap-1.5">
          <span className="size-2.5 bg-positive" />
          Learned
        </span>
        <span className="flex items-center gap-1.5">
          <span className="size-2.5 bg-warn" />
          Not learned
        </span>
      </div>
    </>
  );
}
