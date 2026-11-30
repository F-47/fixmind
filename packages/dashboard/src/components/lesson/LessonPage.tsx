import { ArrowLeft, ChevronDown } from "lucide-react";
import { type ReactNode, useEffect, useState } from "react";
import { LessonCodeSection } from "@/components/lesson/LessonCodeSection";
import { LessonHeader } from "@/components/lesson/LessonHeader";
import { LessonQuestionsSection } from "@/components/lesson/LessonQuestionsSection";
import { LessonRecallBlock, type SelfCheck } from "@/components/lesson/LessonRecallBlock";
import { lessonSectionHeading, lessonTagClass } from "@/components/lesson/lessonStyles";
import { MarkdownText } from "@/components/shared/MarkdownText";
import type { DashboardLesson, Understanding } from "@/lib/types";

interface Props {
  lesson: DashboardLesson | null;
  reviewMode: boolean;
  onBack(): void;
  onStartReview(): void;
  onSave(answers: Record<string, string>, understanding: Understanding): Promise<void>;
  onDelete(id: string): void;
}

export function LessonPage({ lesson, reviewMode, onBack, onStartReview, onSave, onDelete }: Props) {
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [understanding, setUnderstanding] = useState<Understanding | "">("");
  const [error, setError] = useState("");
  const [revealed, setRevealed] = useState<Record<string, boolean>>({});
  const [selfChecks, setSelfChecks] = useState<Record<string, SelfCheck>>({});

  // biome-ignore lint/correctness/useExhaustiveDependencies: lesson and mode changes start a fresh review form
  useEffect(() => {
    setAnswers({});
    setUnderstanding("");
    setError("");
    setRevealed({});
    setSelfChecks({});
  }, [lesson?.id, reviewMode]);

  if (!lesson) {
    return (
      <section className="py-8 text-ink">
        <h1 className="mt-6 font-serif text-3xl font-bold tracking-tight">Lesson not found</h1>
        <p className="mt-3 max-w-xl text-base leading-relaxed text-muted">
          The lesson may have been deleted, or the link no longer points to a valid id.
        </p>
      </section>
    );
  }

  async function submit() {
    if (!understanding) {
      setError("Choose how well you understand the lesson.");
      return;
    }
    try {
      await onSave(answers, understanding);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : String(caught));
    }
  }

  return (
    <section className="text-ink">
      <article>
        <button
          type="button"
          className="mb-6 inline-flex items-center gap-2 py-2 font-mono text-[11px] uppercase tracking-[.18em] text-muted transition hover:border-accent/40 hover:text-ink"
          onClick={onBack}
        >
          <ArrowLeft className="size-3.5" />
          Back to dashboard
        </button>
        <LessonHeader lesson={lesson} reviewMode={reviewMode} />

        {lesson.context && (
          <ArticleSection title="The situation">
            <MarkdownText className={proseClass}>{lesson.context}</MarkdownText>
          </ArticleSection>
        )}

        <ArticleSection title={lesson.context ? "What went wrong" : "What broke"}>
          <MarkdownText className={proseClass}>{lesson.problem}</MarkdownText>
        </ArticleSection>

        <LessonRecallBlock
          title="Why it happened"
          prompt="Before reading on: why did this happen? Explain the underlying mechanism in your own words, not just the symptom."
          referenceText={`${lesson.mistake} ${lesson.conceptExplanation ?? ""} ${lesson.rootCause}`}
          reviewMode={reviewMode}
          answer={answers.__rootCause ?? ""}
          onAnswerChange={(value) => setAnswers((prev) => ({ ...prev, __rootCause: value }))}
          revealed={Boolean(revealed.__rootCause)}
          onToggleReveal={() =>
            setRevealed((prev) => ({
              ...prev,
              __rootCause: !prev.__rootCause,
            }))
          }
          check={selfChecks.__rootCause}
          onCheck={(value) => setSelfChecks((prev) => ({ ...prev, __rootCause: value }))}
          reveal={
            <div className="grid gap-5">
              <LabeledProse label="The mistake">{lesson.mistake}</LabeledProse>
              {lesson.conceptExplanation && (
                <LabeledProse label="How it really works">{lesson.conceptExplanation}</LabeledProse>
              )}
              <LabeledProse label={lesson.conceptExplanation ? "Why it broke here" : "Root cause"}>
                {lesson.rootCause}
              </LabeledProse>
            </div>
          }
        />

        {reviewMode && !revealed.__rootCause ? (
          <p className="mt-8 border-t border-line pt-6 text-sm leading-relaxed text-muted">
            The fix, how to spot this bug, and where else it bites appear once you reveal the answer
            above.
          </p>
        ) : (
          <>
            <ArticleSection title="The fix">
              <MarkdownText className={proseClass}>{lesson.fixSummary}</MarkdownText>
              <LessonCodeSection lesson={lesson} />
            </ArticleSection>

            {lesson.howToSpot && (
              <ArticleSection title="How to spot it next time">
                <MarkdownText className={proseClass}>{lesson.howToSpot}</MarkdownText>
              </ArticleSection>
            )}

            {lesson.relatedPitfalls && (
              <ArticleSection title="Where else this bites">
                <MarkdownText className={proseClass}>{lesson.relatedPitfalls}</MarkdownText>
              </ArticleSection>
            )}
          </>
        )}

        <LessonRecallBlock
          title="When this doesn't apply"
          prompt="Before reading on: in what situation would this lesson's advice be wrong or unnecessary?"
          referenceText={lesson.whenNotApplicable ?? "Not captured for this lesson."}
          reviewMode={reviewMode}
          answer={answers.__scope ?? ""}
          onAnswerChange={(value) => setAnswers((prev) => ({ ...prev, __scope: value }))}
          revealed={Boolean(revealed.__scope)}
          onToggleReveal={() => setRevealed((prev) => ({ ...prev, __scope: !prev.__scope }))}
          check={selfChecks.__scope}
          onCheck={(value) => setSelfChecks((prev) => ({ ...prev, __scope: value }))}
          reveal={
            lesson.whenNotApplicable ? (
              <MarkdownText className="text-base leading-relaxed">
                {lesson.whenNotApplicable}
              </MarkdownText>
            ) : (
              <p className="text-base leading-relaxed">Not captured for this lesson.</p>
            )
          }
        />

        <LessonQuestionsSection
          lesson={lesson}
          reviewMode={reviewMode}
          answers={answers}
          setAnswers={setAnswers}
          understanding={understanding}
          setUnderstanding={setUnderstanding}
          error={error}
          onSave={submit}
          onStartReview={onStartReview}
          onDelete={() => onDelete(lesson.id)}
          revealed={revealed}
          setRevealed={setRevealed}
          selfChecks={selfChecks}
          setSelfChecks={setSelfChecks}
        />

        <ProjectDetails lesson={lesson} />
      </article>
    </section>
  );
}

const proseClass = "text-base leading-relaxed";

function ArticleSection({ title, children }: { title: string; children: ReactNode }) {
  return (
    <>
      <h2 className={lessonSectionHeading}>{title}</h2>
      {children}
    </>
  );
}

function LabeledProse({ label, children }: { label: string; children: string }) {
  return (
    <div>
      <div className="font-mono text-[10px] uppercase tracking-[.2em] text-muted">{label}</div>
      <MarkdownText className={`mt-1.5 ${proseClass}`}>{children}</MarkdownText>
    </div>
  );
}

function ProjectDetails({ lesson }: { lesson: DashboardLesson }) {
  if (!lesson.originalPrompt && lesson.filesChanged.length === 0) return null;
  return (
    <details className="group mt-10 border-t border-line pt-6">
      <summary className="flex cursor-pointer list-none items-center gap-2 font-mono text-[11px] uppercase tracking-[.18em] text-muted transition hover:text-ink">
        <ChevronDown className="size-3.5 transition-transform group-open:rotate-180" />
        Project details
      </summary>
      <div className="mt-5 grid gap-6">
        {lesson.originalPrompt && (
          <div>
            <div className="font-mono text-[10px] uppercase tracking-[.2em] text-muted">
              Original prompt
            </div>
            <MarkdownText className="mt-2 border-l-2 border-line pl-4 text-sm leading-relaxed text-muted italic">
              {lesson.originalPrompt}
            </MarkdownText>
          </div>
        )}
        {lesson.filesChanged.length > 0 && (
          <div>
            <div className="font-mono text-[10px] uppercase tracking-[.2em] text-muted">
              Files involved
            </div>
            <div className="mt-2 flex flex-wrap gap-2">
              {lesson.filesChanged.map((file) => (
                <span className={lessonTagClass} key={file}>
                  {file}
                </span>
              ))}
            </div>
          </div>
        )}
      </div>
    </details>
  );
}
