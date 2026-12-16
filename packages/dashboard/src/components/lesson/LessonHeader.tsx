import { Bug, ExternalLink } from "lucide-react";
import { lessonTagClass } from "@/components/lesson/lessonStyles";
import { cn } from "@/components/shared/cn";
import { LessonMeta } from "@/components/shared/LessonMeta";
import { webLink } from "@/lib/format";
import type { DashboardLesson } from "@/lib/types";

export function LessonHeader({
  lesson,
  reviewMode = false,
}: {
  lesson: DashboardLesson;
  reviewMode?: boolean;
}) {
  return (
    <header>
      <h1 className="text-3xl leading-tight font-bold tracking-tight text-balance">
        {lesson.title}
      </h1>
      {!reviewMode && (
        <p className="mt-2 text-lg leading-relaxed text-muted">{lesson.displayTakeaway}</p>
      )}

      <div className="mt-4">
        <LessonMeta lesson={lesson} />
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-2">
        <span className={cn(lessonTagClass, "text-warn")}>
          <Bug className="size-4" />
          {lesson.displayPattern}
        </span>
        {lesson.concepts.map((concept) => (
          <span className={lessonTagClass} key={concept}>
            {concept}
          </span>
        ))}
        {lesson.tags?.map((tag) =>
          webLink(tag.url) ? (
            <a
              key={tag.name}
              href={webLink(tag.url)}
              target="_blank"
              rel="noopener noreferrer"
              className={cn(lessonTagClass, "text-accent hover:underline")}
            >
              {tag.name}
              <ExternalLink className="size-3.5" />
            </a>
          ) : (
            <span className={lessonTagClass} key={tag.name}>
              {tag.name}
            </span>
          ),
        )}
      </div>
    </header>
  );
}
