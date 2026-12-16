import { Brain } from "lucide-react";
import { useEffect, useState } from "react";
import { LessonDeleteControl } from "@/components/lesson/LessonDeleteControl";
import {
  LessonExplanationCoverageHint,
  RevealLabel,
  RevealRegion,
} from "@/components/lesson/LessonRecallBlock";
import { LessonSection } from "@/components/lesson/LessonSection";
import { SECTIONS } from "@/components/lesson/lessonSections";
import { cn } from "@/components/shared/cn";
import { field, primaryButton, secondaryButton } from "@/components/shared/controlStyles";
import { panel } from "@/components/shared/layoutStyles";
import { MarkdownText } from "@/components/shared/MarkdownText";
import { SelectInput } from "@/components/shared/SelectInput";
import { SelfCheckButtons } from "@/components/shared/SelfCheckButtons";
import type { LessonReviewForm } from "@/hooks/useLessonReviewForm";
import type { DashboardLesson, Understanding } from "@/lib/types";

const REVIEW_RESULT_OPTIONS = [
  ["", "Choose result"],
  ["understood", "Learned"],
  ["partial", "Not learned"],
] as const;

interface Props {
  lesson: DashboardLesson;
  reviewMode: boolean;
  form: LessonReviewForm;
  onStartReview(): void;
  onDelete(): Promise<void>;
}

export function LessonQuestionsSection({
  lesson,
  reviewMode,
  form,
  onStartReview,
  onDelete,
}: Props) {
  const [confirmingDelete, setConfirmingDelete] = useState(false);

  // biome-ignore lint/correctness/useExhaustiveDependencies: lesson and mode changes dismiss stale confirmation state
  useEffect(() => {
    setConfirmingDelete(false);
  }, [lesson.id, reviewMode]);

  const totalQuestions = lesson.reviewQuestions.length;
  const checkedCount = lesson.reviewQuestions.filter((q) => form.selfCheck(q.id)).length;

  const recallKeys = [
    "__rootCause",
    ...(lesson.whenNotApplicable ? ["__scope"] : []),
    ...lesson.reviewQuestions.map((q) => q.id),
  ];
  const recallScore = recallKeys.reduce((sum, key) => {
    if (form.selfCheck(key) === "got") return sum + 1;
    if (form.selfCheck(key) === "partial") return sum + 0.5;
    return sum;
  }, 0);
  const recallChecked = recallKeys.filter((key) => form.selfCheck(key)).length;

  return (
    <div className={panel}>
      <LessonSection section={SECTIONS.check}>
        {totalQuestions > 0 && (
          <p className="text-sm text-muted tabular-nums">
            {checkedCount} of {totalQuestions} checked
          </p>
        )}
        {lesson.reviewQuestions.map((question, index) => {
          const isRevealed = Boolean(form.isRevealed(question.id));
          const check = form.selfCheck(question.id);
          return (
            <div className="mt-6 grid grid-cols-[1.25rem_minmax(0,1fr)] gap-2" key={question.id}>
              <span className="text-base leading-relaxed text-muted tabular-nums">
                {index + 1}.
              </span>
              <div>
                <MarkdownText className="max-w-[76ch] text-[17px] leading-relaxed font-medium">
                  {question.question}
                </MarkdownText>
                {reviewMode && (
                  <textarea
                    aria-label={`Answer to question ${index + 1}`}
                    className={cn(field, "mt-3 min-h-28 p-3 text-base")}
                    value={form.answer(question.id)}
                    onChange={(event) => form.setAnswer(question.id, event.target.value)}
                    placeholder="Answer in your own words before revealing the expected answer"
                  />
                )}
                <button
                  type="button"
                  className={cn(secondaryButton, "mt-3")}
                  onClick={() => form.toggleReveal(question.id)}
                >
                  <RevealLabel revealed={isRevealed} />
                </button>
                <RevealRegion revealed={isRevealed}>
                  <MarkdownText className="max-w-[76ch] text-[17px] leading-relaxed">
                    {question.expectedAnswer}
                  </MarkdownText>
                  {reviewMode && (
                    <LessonExplanationCoverageHint
                      answer={form.answer(question.id)}
                      reference={question.expectedAnswer}
                    />
                  )}
                  <div className="mt-4">
                    <SelfCheckButtons
                      value={check}
                      onChange={(value) => form.setSelfCheck(question.id, value)}
                    />
                  </div>
                </RevealRegion>
              </div>
            </div>
          );
        })}
      </LessonSection>

      {lesson.reviewQuestions.some((q) => q.userAnswer) && (
        <>
          <h3 className="mt-8 mb-3 text-lg font-semibold tracking-tight">Your previous answers</h3>
          <div className="grid gap-4">
            {lesson.reviewQuestions
              .filter((q) => q.userAnswer)
              .map((q) => (
                <div className="max-w-[76ch] text-[17px] leading-relaxed text-muted" key={q.id}>
                  <p className="font-medium text-ink">{q.question}</p>
                  <p className="mt-1">{q.userAnswer}</p>
                </div>
              ))}
          </div>
        </>
      )}

      {form.error && (
        <p role="alert" className="mt-6 rounded-lg bg-danger/10 px-4 py-3 text-sm text-danger">
          {form.error}
        </p>
      )}

      {reviewMode ? (
        <div className="mt-8 border-t border-line pt-8">
          <p className="mb-4 text-sm text-muted tabular-nums">
            Self-check score {recallScore} of {recallKeys.length}, with {recallChecked} of{" "}
            {recallKeys.length} checked
          </p>
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex flex-wrap items-center gap-3">
              <SelectInput
                className="min-w-48"
                ariaLabel="Review result"
                value={form.understanding}
                onChange={(value) => form.setUnderstanding(value as Understanding | "")}
                options={REVIEW_RESULT_OPTIONS}
                highlighted={form.understanding !== ""}
              />
              <button
                type="button"
                className={primaryButton}
                onClick={() => void form.submit()}
                disabled={!form.understanding || form.saving}
              >
                {form.saving ? "Saving…" : "Save review"}
              </button>
            </div>
            <LessonDeleteControl
              confirming={confirmingDelete}
              onRequest={() => setConfirmingDelete(true)}
              onCancel={() => setConfirmingDelete(false)}
              onConfirm={onDelete}
            />
          </div>
        </div>
      ) : (
        <div className="mt-8 border-t border-line pt-8">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <button type="button" className={primaryButton} onClick={onStartReview}>
              <Brain className="size-4" />
              Test my recall
            </button>
            <LessonDeleteControl
              confirming={confirmingDelete}
              onRequest={() => setConfirmingDelete(true)}
              onCancel={() => setConfirmingDelete(false)}
              onConfirm={onDelete}
            />
          </div>
        </div>
      )}
    </div>
  );
}
