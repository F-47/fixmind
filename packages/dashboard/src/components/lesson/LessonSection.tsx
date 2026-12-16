import type { ReactNode } from "react";
import type { LessonSectionInfo } from "@/components/lesson/lessonSections";
import { lessonSectionHeading } from "@/components/lesson/lessonStyles";

interface Props {
  section: LessonSectionInfo;
  children: ReactNode;
}

export function LessonSection({ section, children }: Props) {
  return (
    <section id={section.id} className="scroll-mt-24">
      <h2 className={lessonSectionHeading}>
        <section.icon className="size-5 shrink-0 text-muted" />
        {section.title}
      </h2>
      {children}
    </section>
  );
}
