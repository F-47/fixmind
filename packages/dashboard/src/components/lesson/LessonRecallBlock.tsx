import { Eye, EyeOff } from "lucide-react";
import type { ReactNode } from "react";
import { LessonSection } from "@/components/lesson/LessonSection";
import type { LessonSectionInfo } from "@/components/lesson/lessonSections";
import { cn } from "@/components/shared/cn";
import { field, secondaryButton } from "@/components/shared/controlStyles";
import { type SelfCheck, SelfCheckButtons } from "@/components/shared/SelfCheckButtons";
import { recallCoverage } from "@/lib/recall";

export function LessonExplanationCoverageHint({
  answer,
  reference,
}: {
  answer: string;
  reference: string;
}) {
  const trimmed = answer.trim();
  if (!trimmed) return null;

  if (trimmed.split(/\s+/).length < 4) {
    return (
      <p className="mt-3 text-sm leading-relaxed text-muted">
        That&rsquo;s a short answer - before you self-check, try writing a full sentence explaining
        the reasoning, not just naming the topic.
      </p>
    );
  }

  const { ratio, missingTerms, hasSignal } = recallCoverage(trimmed, reference);
  if (!hasSignal || ratio >= 0.5) return null;

  return (
    <p className="mt-3 text-sm leading-relaxed text-muted">
      Your answer may not cover: {missingTerms.slice(0, 4).join(", ")}. Re-read the explanation
      above - if your reasoning gets to the same idea in different words, "Nailed it" is still fair,
      but if it doesn&rsquo;t, mark this "Partly" or "Missed it" instead.
    </p>
  );
}

export interface LessonRecallBlockProps {
  section: LessonSectionInfo;
  prompt: string;
  referenceText: string;
  reviewMode: boolean;
  answer: string;
  onAnswerChange(value: string): void;
  revealed: boolean;
  onToggleReveal(): void;
  check?: SelfCheck;
  onCheck(value: SelfCheck): void;
  reveal: ReactNode;
}

export function LessonRecallBlock({
  section,
  prompt,
  referenceText,
  reviewMode,
  answer,
  onAnswerChange,
  revealed,
  onToggleReveal,
  check,
  onCheck,
  reveal,
}: LessonRecallBlockProps) {
  if (!reviewMode) {
    return <LessonSection section={section}>{reveal}</LessonSection>;
  }

  return (
    <LessonSection section={section}>
      <p className="text-base leading-relaxed text-muted">{prompt}</p>
      <textarea
        aria-label={section.title}
        className={cn(field, "mt-3 min-h-28 p-3 text-base")}
        value={answer}
        onChange={(event) => onAnswerChange(event.target.value)}
        placeholder="Answer in your own words before revealing"
      />
      <button type="button" className={cn(secondaryButton, "mt-3")} onClick={onToggleReveal}>
        <RevealLabel revealed={revealed} />
      </button>
      <RevealRegion revealed={revealed}>
        {reveal}
        <LessonExplanationCoverageHint answer={answer} reference={referenceText} />
        <div className="mt-4">
          <SelfCheckButtons value={check} onChange={onCheck} />
        </div>
      </RevealRegion>
    </LessonSection>
  );
}

export function RevealLabel({ revealed }: { revealed: boolean }) {
  const Icon = revealed ? EyeOff : Eye;
  return (
    <>
      <Icon className="size-4" />
      {revealed ? "Hide answer" : "Reveal answer"}
    </>
  );
}

export function RevealRegion({ revealed, children }: { revealed: boolean; children: ReactNode }) {
  return (
    <div
      inert={!revealed}
      className={cn(
        "grid transition-[grid-template-rows] duration-200 ease-out motion-reduce:transition-none",
        revealed ? "grid-rows-[1fr]" : "grid-rows-[0fr]",
      )}
    >
      <div className="overflow-hidden">
        <div className="pt-5 pb-0.5">{children}</div>
      </div>
    </div>
  );
}
