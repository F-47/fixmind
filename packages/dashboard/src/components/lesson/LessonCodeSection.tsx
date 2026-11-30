import { CodeBlock } from "@/components/shared/CodeBlock";
import { MarkdownText } from "@/components/shared/MarkdownText";
import type { DashboardLesson } from "@/lib/types";

export function LessonCodeSection({ lesson }: { lesson: DashboardLesson }) {
  const hasCode = Boolean(lesson.badCodeExample || lesson.goodCodeExample || lesson.codeExample);
  if (!hasCode) return null;

  const broken = lesson.badCodeExample ?? "A broken example was not captured for this lesson.";
  const corrected =
    lesson.goodCodeExample ??
    lesson.codeExample ??
    "A corrected example was not captured for this lesson.";
  const hasBothExamples = Boolean(
    lesson.badCodeExample && (lesson.goodCodeExample || lesson.codeExample),
  );

  return (
    <div className="mt-6">
      <div className="grid grid-cols-2 gap-4 max-[640px]:grid-cols-1">
        <CodeBlock
          label="Broken approach"
          value={broken}
          compareWith={hasBothExamples ? corrected : undefined}
          kind="bad"
          filesChanged={lesson.filesChanged}
        />
        <CodeBlock
          label="Correct approach"
          value={corrected}
          compareWith={hasBothExamples ? broken : undefined}
          kind="good"
          filesChanged={lesson.filesChanged}
        />
      </div>
      {lesson.codeExplanation && (
        <div className="mt-6">
          <div className="font-mono text-[10px] uppercase tracking-[.2em] text-muted">
            Key difference
          </div>
          <MarkdownText className="mt-2 text-sm leading-relaxed">
            {lesson.codeExplanation}
          </MarkdownText>
        </div>
      )}
    </div>
  );
}
