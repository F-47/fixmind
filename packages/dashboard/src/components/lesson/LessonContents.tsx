import type { LessonSectionInfo } from "@/components/lesson/lessonSections";
import { cn } from "@/components/shared/cn";
import { useActiveSection } from "@/hooks/useActiveSection";

export function LessonContents({ sections }: { sections: LessonSectionInfo[] }) {
  const { activeId, pinSection } = useActiveSection(sections.map((section) => section.id));

  return (
    <nav aria-label="On this page" className="sticky top-24 self-start max-lg:hidden">
      <p className="mb-2 px-3 text-sm font-semibold">On this page</p>
      <ul className="grid gap-0.5">
        {sections.map((section) => (
          <li key={section.id}>
            <a
              href={`#${section.id}`}
              aria-current={activeId === section.id ? "location" : undefined}
              className={cn(
                "block rounded-lg px-3 py-1.5 text-sm transition-colors",
                activeId === section.id
                  ? "bg-surface-2 font-medium text-ink"
                  : "text-muted hover:text-ink",
              )}
              onClick={() => pinSection(section.id)}
            >
              {section.title}
            </a>
          </li>
        ))}
      </ul>
    </nav>
  );
}
