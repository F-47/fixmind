import { Bot, Calendar, CircleCheck, CircleDashed } from "lucide-react";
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
