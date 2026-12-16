import { Link2 } from "lucide-react";
import { panel, sectionTitle } from "@/components/shared/layoutStyles";
import type { ProactiveMemoryMatch } from "@/lib/proactive-memory";

interface Props {
  matches: ProactiveMemoryMatch[];
  onOpenLesson(lessonId: string): void;
}

export function RelatedLessons({ matches, onOpenLesson }: Props) {
  if (matches.length === 0) return null;

  return (
    <section id="related" className={`${panel} scroll-mt-24`}>
      <h2 className={sectionTitle}>
        <Link2 className="size-5 text-muted" />
        Related lessons
      </h2>
      <ul className="mt-2 divide-y divide-line">
        {matches.map(({ lesson, matchedFields }) => (
          <li key={lesson.id}>
            <button
              type="button"
              className="group block w-full py-3 text-left"
              onClick={() => onOpenLesson(lesson.id)}
            >
              <span className="block text-base font-medium transition-colors group-hover:text-accent">
                {lesson.title}
              </span>
              <span className="mt-0.5 block text-sm leading-relaxed text-muted">
                {lesson.displayTakeaway}
              </span>
              {matchedFields.length > 0 && (
                <span className="mt-0.5 block text-[13px] text-muted">
                  Same {matchedFields.slice(0, 3).join(", ")}
                </span>
              )}
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
