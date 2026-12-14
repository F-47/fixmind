import { ArrowRight, CheckCircle2 } from "lucide-react";
import { cn } from "@/components/shared/cn";
import { MarkdownText } from "@/components/shared/MarkdownText";
import type { PracticeCardState } from "@/hooks/usePracticeCard";
import type { PracticeCard } from "@/lib/practice";
import { normalizeText } from "@/lib/practice-text";

interface Props {
  card: PracticeCard;
  progress: { current: number; total: number };
  practice: PracticeCardState;
}

export function PracticePromptCard({ card, progress, practice }: Props) {
  return (
    <section className="rounded-3xl border border-line bg-page p-6 shadow-[0_24px_80px_-56px_rgba(0,0,0,0.35)]">
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-line pb-4">
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <p className="font-mono text-[10px] uppercase tracking-[.22em] text-muted">
              Practice prompt
            </p>
            <span className="rounded-full border border-line px-3 py-1 font-mono text-[11px] tracking-[.18em] text-muted">
              {progress.current} / {progress.total}
            </span>
          </div>
          <h2 className="text-2xl font-semibold tracking-tight text-ink">
            {card.question.question}
          </h2>
        </div>
        <span className="inline-flex items-center rounded-full border border-line px-3 py-1 font-mono text-[10px] uppercase tracking-[.18em] text-muted">
          {card.mode === "mcq" ? "Multiple choice" : "Free response"}
        </span>
      </div>

      <div className="mt-6">
        {!practice.revealed && card.mode === "free" && (
          <textarea
            className="mt-4 min-h-32 w-full resize-none border border-line bg-surface p-3 text-ink outline-none focus:border-accent"
            value={practice.answer}
            onChange={(event) => practice.setAnswer(event.target.value)}
            placeholder="Write your answer before revealing the explanation"
          />
        )}

        {card.mode === "mcq" && (
          <div className="mt-4 grid gap-3">
            {card.options.map((option, index) => {
              const selected = practice.selectedChoice === option;
              const isCorrectAnswer =
                normalizeText(option) === normalizeText(card.question.expectedAnswer);
              const isWrongSelection = practice.mcqFeedback === "wrong" && selected;
              const isCorrectSelection = practice.mcqFeedback === "correct" && selected;
              const isRevealedAnswer = practice.mcqFeedback !== null && isCorrectAnswer;
              return (
                <button
                  key={option}
                  type="button"
                  className={cn(
                    "rounded-2xl border px-4 py-3 text-left transition",
                    isCorrectSelection || isRevealedAnswer
                      ? "border-positive/60 bg-positive/10 text-positive"
                      : isWrongSelection
                        ? "border-danger/60 bg-danger/10 text-danger"
                        : selected
                          ? "border-accent/50 bg-accent/10 text-ink"
                          : "border-line bg-surface text-muted hover:border-accent/40 hover:text-ink",
                  )}
                  onClick={() => practice.chooseOption(option)}
                  disabled={practice.saving || practice.mcqFeedback !== null}
                >
                  <div className="font-mono text-[10px] uppercase tracking-[.18em]">
                    {index + 1}.
                  </div>
                  <div className="mt-1 text-sm leading-relaxed">{option}</div>
                </button>
              );
            })}
          </div>
        )}

        {practice.revealed && <RevealPanel card={card} />}

        <div className="mt-5 flex flex-wrap items-center justify-end gap-3">
          {!practice.revealed && card.mode === "free" ? (
            <button
              type="button"
              className="inline-flex items-center gap-2 border border-accent/30 bg-accent px-4 py-2.5 font-mono text-[11px] font-bold uppercase tracking-[.2em] text-page transition hover:translate-y-[-1px]"
              onClick={practice.reveal}
            >
              Reveal answer
              <ArrowRight className="size-3.5" />
            </button>
          ) : card.mode === "free" ? (
            <>
              <button
                type="button"
                className="inline-flex items-center gap-2 border border-positive/30 bg-positive/10 px-4 py-2.5 font-mono text-[11px] font-bold uppercase tracking-[.2em] text-positive transition hover:border-positive/50"
                onClick={() => practice.saveUnderstanding("understood")}
                disabled={practice.saving}
              >
                <CheckCircle2 className="size-3.5" />
                Nailed it
              </button>
              <button
                type="button"
                className="inline-flex items-center gap-2 border border-accent/30 bg-accent/10 px-4 py-2.5 font-mono text-[11px] font-bold uppercase tracking-[.2em] text-accent transition hover:border-accent/50"
                onClick={() => practice.saveUnderstanding("partial")}
                disabled={practice.saving}
              >
                Partly
              </button>
              <button
                type="button"
                className="inline-flex items-center gap-2 border border-danger/30 bg-danger/10 px-4 py-2.5 font-mono text-[11px] font-bold uppercase tracking-[.2em] text-danger transition hover:border-danger/50"
                onClick={() => practice.saveUnderstanding("copied_blindly")}
                disabled={practice.saving}
              >
                Missed it
              </button>
            </>
          ) : practice.mcqFeedback ? (
            <button
              type="button"
              className="inline-flex items-center gap-2 border border-accent/30 bg-accent px-4 py-2.5 font-mono text-[11px] font-bold uppercase tracking-[.2em] text-page transition hover:translate-y-[-1px]"
              onClick={practice.advanceMcq}
              disabled={practice.saving}
            >
              Save and next
              <ArrowRight className="size-3.5" />
            </button>
          ) : null}
        </div>

        {practice.error && (
          <p className="mt-4 rounded-xl border border-danger/20 bg-danger/5 px-4 py-3 text-sm text-danger">
            {practice.error}
          </p>
        )}
      </div>
    </section>
  );
}

function RevealPanel({ card }: { card: PracticeCard }) {
  return (
    <div className="mt-6 grid gap-5 rounded-2xl border border-line bg-surface/60 p-5">
      {card.mode === "free" && (
        <div>
          <div className="font-mono text-[10px] uppercase tracking-[.2em] text-muted">
            Expected answer
          </div>
          <MarkdownText className="mt-1.5 text-sm leading-relaxed text-ink">
            {card.question.expectedAnswer}
          </MarkdownText>
        </div>
      )}
      {card.lesson.whenNotApplicable && (
        <div>
          <div className="font-mono text-[10px] uppercase tracking-[.2em] text-muted">
            When this does not apply
          </div>
          <MarkdownText className="mt-1.5 text-sm leading-relaxed text-muted">
            {card.lesson.whenNotApplicable}
          </MarkdownText>
        </div>
      )}
    </div>
  );
}
