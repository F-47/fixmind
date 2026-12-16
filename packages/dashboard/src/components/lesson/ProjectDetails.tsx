import { FileCode } from "lucide-react";
import { LessonSection } from "@/components/lesson/LessonSection";
import { hasProjectDetails, SECTIONS } from "@/components/lesson/lessonSections";
import { lessonSubheading, lessonTagClass } from "@/components/lesson/lessonStyles";
import { panel } from "@/components/shared/layoutStyles";
import { MarkdownText } from "@/components/shared/MarkdownText";
import type { DashboardLesson } from "@/lib/types";

export function ProjectDetails({ lesson }: { lesson: DashboardLesson }) {
  if (!hasProjectDetails(lesson)) return null;

  return (
    <div className={panel}>
      <LessonSection section={SECTIONS.project}>
        <div className="grid gap-5">
          {lesson.filesChanged.length > 0 && (
            <div>
              <h3 className={lessonSubheading}>Files involved</h3>
              <ul className="mt-2 flex flex-wrap gap-2">
                {lesson.filesChanged.map((file) => (
                  <li className={`${lessonTagClass} font-mono break-all`} key={file}>
                    <FileCode className="size-4 shrink-0" />
                    {file}
                  </li>
                ))}
              </ul>
            </div>
          )}
          {lesson.originalPrompt && (
            <div>
              <h3 className={lessonSubheading}>Original prompt</h3>
              <MarkdownText className="max-w-[76ch] text-base leading-relaxed text-muted">
                {lesson.originalPrompt}
              </MarkdownText>
            </div>
          )}
        </div>
      </LessonSection>
    </div>
  );
}
