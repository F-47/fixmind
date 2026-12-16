import { Trash2 } from "lucide-react";
import { useState } from "react";
import { ConfirmDeleteDialog } from "@/components/shared/ConfirmDeleteDialog";
import { LessonMeta } from "@/components/shared/LessonMeta";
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
        className="group cursor-pointer border-t border-line px-5 py-4 transition-colors first:border-t-0 hover:bg-surface-2"
        onClick={() => onOpen(lesson, false)}
      >
        <h3 className="text-lg leading-snug font-semibold tracking-tight transition-colors group-hover:text-accent">
          <button
            type="button"
            className="text-left"
            onClick={(event) => {
              event.stopPropagation();
              onOpen(lesson, false);
            }}
          >
            {lesson.title}
          </button>
        </h3>
        <p className="mt-1 max-w-[90ch] text-sm leading-relaxed text-muted">
          {lesson.displayTakeaway}
        </p>
        <div className="mt-2 flex items-center justify-between gap-4 text-[13px] text-muted">
          <LessonMeta lesson={lesson} />
          <button
            type="button"
            aria-label={`Delete ${lesson.title}`}
            className="-m-2 p-2 transition hover:text-danger pointer-fine:opacity-0 pointer-fine:group-hover:opacity-100 pointer-fine:focus-visible:opacity-100"
            onClick={(event) => {
              event.stopPropagation();
              setConfirmingDelete(true);
            }}
          >
            <Trash2 className="size-4" />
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
