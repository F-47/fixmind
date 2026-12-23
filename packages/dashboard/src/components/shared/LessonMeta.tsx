import { Bot, Calendar, CircleCheck, CircleDashed, Repeat } from "lucide-react";
import { cn } from "@/components/shared/cn";
import { formatDate, formatToolName, statusColor, statusLabel } from "@/lib/format";
import type { DashboardLesson } from "@/lib/types";

export function LessonMeta({ lesson }: { lesson: DashboardLesson }) {
  const StatusIcon = lesson.understanding === "understood" ? CircleCheck : CircleDashed;

  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[13px] text-muted">
      <span className={cn("flex items-center gap-1.5", statusColor(lesson.understanding))}>
        <StatusIcon className="size-4" />
        {statusLabel(lesson.understanding)}
      </span>
      {lesson.repeatOf.length > 0 && (
        <span
          className="flex items-center gap-1.5 text-warn"
          title={`This mistake pattern came up in ${lesson.repeatOf.length} earlier ${lesson.repeatOf.length === 1 ? "lesson" : "lessons"}`}
        >
          <Repeat className="size-4" />
          {lesson.repeatOf.length === 1 ? "Repeat" : `Repeat ×${lesson.repeatOf.length}`}
        </span>
      )}
      <span className="flex items-center gap-1.5">
        <Calendar className="size-4" />
        {formatDate(lesson.createdAt)}
      </span>
      <span className="flex items-center gap-1.5">
        <Bot className="size-4" />
        {formatToolName(lesson.tool)}
      </span>
    </div>
  );
}
