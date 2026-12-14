import { Trash2 } from "lucide-react";
import { useState } from "react";
import { ConfirmDeleteDialog } from "@/components/shared/ConfirmDeleteDialog";
import { cn } from "@/components/shared/cn";
import { formatDate, statusColor, statusLabel } from "@/lib/format";
import type { DashboardLesson } from "@/lib/types";

interface Props {
  lesson: DashboardLesson;
  onOpen(lesson: DashboardLesson, review: boolean): void;
  onDelete(id: string): Promise<void>;
}

export function LessonCard({ lesson, onOpen, onDelete }: Props) {
  const [confirmingDelete, setConfirmingDelete] = useState(false);

  return (
    <>
      {/* biome-ignore lint/a11y/useKeyWithClickEvents: the title button is the keyboard path; the card click is a larger mouse target */}
      <article
        className="group cursor-pointer border-t border-line py-5 first:border-t-0 first:pt-0"
        onClick={() => onOpen(lesson, false)}
      >
        <h3 className="font-serif text-xl font-semibold tracking-tight transition group-hover:text-accent">
          <button
            type="button"
            className="cursor-pointer border-0 bg-transparent p-0 text-left font-[inherit] text-inherit"
            onClick={(event) => {
              event.stopPropagation();
              onOpen(lesson, false);
            }}
          >
            {lesson.title}
          </button>
        </h3>
        <p className="mt-1.5 max-w-2xl text-sm leading-relaxed text-muted">
          {lesson.displayTakeaway}
        </p>
        <div className="mt-3 flex items-center justify-between">
          <div className="flex flex-wrap items-center font-mono text-[11px] text-muted gap-x-2 gap-y-1.5">
            <span
              className={cn(
                "flex shrink-0 items-center gap-1.5 font-mono text-[10px] uppercase tracking-[.15em]",
                statusColor(lesson.understanding),
              )}
            >
              {statusLabel(lesson.understanding)}
            </span>
            <span className="h-4 w-px bg-line" />
            <span className="text-accent">{formatDate(lesson.createdAt)}</span>
            <span className="h-4 w-px bg-line" />
            <span>{lesson.tool}</span>
          </div>
          <button
            type="button"
            className="cursor-pointer border-0 bg-transparent p-0 opacity-0 transition group-hover:opacity-100 hover:text-danger"
            onClick={(event) => {
              event.stopPropagation();
              setConfirmingDelete(true);
            }}
          >
            <Trash2 className="size-3.5" />
          </button>
        </div>
      </article>
      <ConfirmDeleteDialog
        open={confirmingDelete}
        onCancel={() => setConfirmingDelete(false)}
        onConfirm={() => onDelete(lesson.id)}
      />
    </>
  );
}
