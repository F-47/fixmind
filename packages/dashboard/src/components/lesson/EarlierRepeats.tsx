import { Repeat } from "lucide-react";
import { formatDate } from "@/lib/format";
import type { DashboardLesson } from "@/lib/types";

interface Props {
  pattern: string;
  lessons: DashboardLesson[];
  onOpenLesson(lessonId: string): void;
}

export function EarlierRepeats({ pattern, lessons, onOpenLesson }: Props) {
  if (lessons.length === 0) return null;

  return (
    <section className="mt-6 rounded-xl border border-warn/30 bg-warn/5 px-5 py-4">
      <h2 className="flex items-center gap-2 text-base font-medium text-warn">
        <Repeat className="size-4" />
        You&rsquo;ve hit this before
      </h2>
      <p className="mt-1 text-sm leading-relaxed text-muted">
        The mistake pattern &ldquo;{pattern}&rdquo; came up in {lessons.length} earlier{" "}
        {lessons.length === 1 ? "lesson" : "lessons"}.
      </p>
      <ul className="mt-2 grid gap-1">
        {lessons.map((earlier) => (
          <li key={earlier.id} className="flex flex-wrap items-baseline gap-x-3 text-sm">
            <button
              type="button"
              className="text-left font-medium transition-colors hover:text-accent"
              onClick={() => onOpenLesson(earlier.id)}
            >
              {earlier.title}
            </button>
            <span className="text-[13px] text-muted">{formatDate(earlier.createdAt)}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}
