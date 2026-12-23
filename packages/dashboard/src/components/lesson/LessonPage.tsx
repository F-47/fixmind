import { EarlierRepeats } from "@/components/lesson/EarlierRepeats";
import { LessonCodeSection } from "@/components/lesson/LessonCodeSection";
import { LessonContents } from "@/components/lesson/LessonContents";
import { LessonHeader } from "@/components/lesson/LessonHeader";
import { LessonQuestionsSection } from "@/components/lesson/LessonQuestionsSection";
import { LessonRecallBlock } from "@/components/lesson/LessonRecallBlock";
import { LessonSection } from "@/components/lesson/LessonSection";
import { SECTIONS, visibleSections } from "@/components/lesson/lessonSections";
import { lessonSubheading } from "@/components/lesson/lessonStyles";
import { ProjectDetails } from "@/components/lesson/ProjectDetails";
import { BackLink } from "@/components/shared/BackLink";
import { panel } from "@/components/shared/layoutStyles";
import { MarkdownText } from "@/components/shared/MarkdownText";
import { RelatedLessons } from "@/components/shared/RelatedLessons";
import { useLessonReviewForm } from "@/hooks/useLessonReviewForm";
import type { ProactiveMemoryMatch } from "@/lib/proactive-memory";
import type { DashboardLesson, Understanding } from "@/lib/types";

interface Props {
  lesson: DashboardLesson;
  reviewMode: boolean;
  relatedMatches: ProactiveMemoryMatch[];
  earlierLessons: DashboardLesson[];
  onOpenLesson(lessonId: string): void;
  onStartReview(): void;
  onSave(answers: Record<string, string>, understanding: Understanding): Promise<void>;
  onDelete(id: string): Promise<void>;
}

export function LessonPage({
  lesson,
  reviewMode,
  relatedMatches,
  earlierLessons,
  onOpenLesson,
  onStartReview,
  onSave,
  onDelete,
}: Props) {
  const form = useLessonReviewForm(`${lesson.id}:${reviewMode}`, onSave);

  const fixHidden = reviewMode && !form.isRevealed("__rootCause");
  const sections = visibleSections(lesson, { fixHidden, hasRelated: relatedMatches.length > 0 });

  return (
    <article>
      <div className="mb-5">
        <BackLink />
      </div>
      <LessonHeader lesson={lesson} reviewMode={reviewMode} />
      {!reviewMode && (
        <EarlierRepeats
          pattern={lesson.displayPattern}
          lessons={earlierLessons}
          onOpenLesson={onOpenLesson}
        />
      )}

      <div className="mt-8 grid gap-8 lg:grid-cols-[minmax(0,1fr)_13.5rem]">
        <div className="grid min-w-0 gap-6">
          <div className={sectionGroup}>
            {lesson.context && (
              <LessonSection section={SECTIONS.situation}>
                <MarkdownText className={proseClass}>{lesson.context}</MarkdownText>
              </LessonSection>
            )}

            <LessonSection section={SECTIONS.problem}>
              <MarkdownText className={proseClass}>{lesson.problem}</MarkdownText>
            </LessonSection>
          </div>

          <div className={panel}>
            <LessonRecallBlock
              section={SECTIONS.cause}
              prompt="Before reading on: why did this happen? Explain the underlying mechanism in your own words, not just the symptom."
              referenceText={`${lesson.mistake} ${lesson.conceptExplanation ?? ""} ${lesson.rootCause}`}
              reviewMode={reviewMode}
              answer={form.answer("__rootCause")}
              onAnswerChange={(value) => form.setAnswer("__rootCause", value)}
              revealed={form.isRevealed("__rootCause")}
              onToggleReveal={() => form.toggleReveal("__rootCause")}
              check={form.selfCheck("__rootCause")}
              onCheck={(value) => form.setSelfCheck("__rootCause", value)}
              reveal={
                <div className="grid gap-5">
                  <LabeledProse label="The mistake">{lesson.mistake}</LabeledProse>
                  {lesson.conceptExplanation && (
                    <LabeledProse label="How it really works">
                      {lesson.conceptExplanation}
                    </LabeledProse>
                  )}
                  <LabeledProse
                    label={lesson.conceptExplanation ? "Why it broke here" : "Root cause"}
                  >
                    {lesson.rootCause}
                  </LabeledProse>
                </div>
              }
            />
          </div>

          {fixHidden ? (
            <p className="text-base leading-relaxed text-muted">
              The fix, how to spot this bug, and where else it bites appear once you reveal the
              answer above.
            </p>
          ) : (
            <div className={panel}>
              <LessonSection section={SECTIONS.fix}>
                <MarkdownText className={proseClass}>{lesson.fixSummary}</MarkdownText>
                <LessonCodeSection lesson={lesson} />
              </LessonSection>
            </div>
          )}

          <div className={sectionGroup}>
            {!fixHidden && lesson.howToSpot && (
              <LessonSection section={SECTIONS.spot}>
                <MarkdownText className={proseClass}>{lesson.howToSpot}</MarkdownText>
              </LessonSection>
            )}
            {!fixHidden && lesson.relatedPitfalls && (
              <LessonSection section={SECTIONS.pitfalls}>
                <MarkdownText className={proseClass}>{lesson.relatedPitfalls}</MarkdownText>
              </LessonSection>
            )}
            <LessonRecallBlock
              section={SECTIONS.scope}
              prompt="Before reading on: in what situation would this lesson's advice be wrong or unnecessary?"
              referenceText={lesson.whenNotApplicable ?? "Not captured for this lesson."}
              reviewMode={reviewMode}
              answer={form.answer("__scope")}
              onAnswerChange={(value) => form.setAnswer("__scope", value)}
              revealed={form.isRevealed("__scope")}
              onToggleReveal={() => form.toggleReveal("__scope")}
              check={form.selfCheck("__scope")}
              onCheck={(value) => form.setSelfCheck("__scope", value)}
              reveal={
                lesson.whenNotApplicable ? (
                  <MarkdownText className={proseClass}>{lesson.whenNotApplicable}</MarkdownText>
                ) : (
                  <p className="text-base leading-relaxed">Not captured for this lesson.</p>
                )
              }
            />
          </div>

          <LessonQuestionsSection
            lesson={lesson}
            reviewMode={reviewMode}
            form={form}
            onStartReview={onStartReview}
            onDelete={() => onDelete(lesson.id)}
          />

          <ProjectDetails lesson={lesson} />
          <RelatedLessons matches={relatedMatches} onOpenLesson={onOpenLesson} />
        </div>
        <LessonContents sections={sections} />
      </div>
    </article>
  );
}

const sectionGroup = `${panel} divide-y divide-line *:py-7 *:first:pt-0 *:last:pb-0`;
const proseClass = "max-w-[76ch] text-[17px] leading-relaxed";

function LabeledProse({ label, children }: { label: string; children: string }) {
  return (
    <div>
      <h3 className={lessonSubheading}>{label}</h3>
      <MarkdownText className={proseClass}>{children}</MarkdownText>
    </div>
  );
}
