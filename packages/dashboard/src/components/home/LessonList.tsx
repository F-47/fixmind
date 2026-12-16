import { LessonCard } from "@/components/home/LessonCard";
import { secondaryButton } from "@/components/shared/controlStyles";
import type { DashboardLesson } from "@/lib/types";

interface Props {
  pageLessons: DashboardLesson[];
  query: string;
  hasLessons: boolean;
  page: number;
  totalPages: number;
  onPageChange(page: number): void;
  onOpen(lesson: DashboardLesson, review: boolean): void;
  onDelete(lessonId: string): Promise<void>;
}

export function LessonList({
  pageLessons,
  query,
  hasLessons,
  page,
  totalPages,
  onPageChange,
  onOpen,
  onDelete,
}: Props) {
  return (
    <>
      <div className="overflow-hidden rounded-xl border border-line bg-surface">
        {pageLessons.length ? (
          pageLessons.map((lesson) => (
            <LessonCard lesson={lesson} onOpen={onOpen} onDelete={onDelete} key={lesson.id} />
          ))
        ) : (
          <div className="p-6">
            <p className="text-lg font-semibold">{emptyTitle(hasLessons, query)}</p>
            <p className="mt-1 max-w-[60ch] text-sm leading-relaxed text-muted">
              {hasLessons
                ? "Try a shorter search, or clear the filters."
                : "Fix a bug with your AI agent and its lesson shows up here."}
            </p>
          </div>
        )}
      </div>

      {totalPages > 1 && (
        <nav
          aria-label="Lesson pages"
          className="mt-4 flex items-center justify-between gap-4 text-sm text-muted"
        >
          <button
            type="button"
            className={secondaryButton}
            onClick={() => onPageChange(page - 1)}
            disabled={page === 1}
          >
            Previous
          </button>
          <span className="tabular-nums">
            Page {page} of {totalPages}
          </span>
          <button
            type="button"
            className={secondaryButton}
            onClick={() => onPageChange(page + 1)}
            disabled={page === totalPages}
          >
            Next
          </button>
        </nav>
      )}
    </>
  );
}

function emptyTitle(hasLessons: boolean, query: string): string {
  if (!hasLessons) return "No lessons yet";
  return query ? `No lessons match "${query}"` : "No lessons match these filters";
}
