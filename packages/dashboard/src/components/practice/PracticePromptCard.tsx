import { Check, Eye, X } from "lucide-react";
import { cn } from "@/components/shared/cn";
import { field, primaryButton } from "@/components/shared/controlStyles";
import { InlineCodeText } from "@/components/shared/InlineCodeText";
import { panel } from "@/components/shared/layoutStyles";
import { MarkdownText } from "@/components/shared/MarkdownText";
import { type SelfCheck, SelfCheckButtons } from "@/components/shared/SelfCheckButtons";
import type { PracticeCardState } from "@/hooks/usePracticeCard";
import type { PracticeCard } from "@/lib/practice";
import { normalizeText } from "@/lib/practice-text";
import type { Understanding } from "@/lib/types";

interface Props {
  card: PracticeCard;
  progress: { current: number; total: number };
  practice: PracticeCardState;
}

const UNDERSTANDING_BY_CHECK: Record<SelfCheck, Understanding> = {
  got: "understood",
  partial: "partial",
  missed: "copied_blindly",
};

export function PracticePromptCard({ card, progress, practice }: Props) {
  return (
    <section className={panel}>
      <p className="text-sm text-muted tabular-nums">
        Question {progress.current} of {progress.total}.{" "}
        {card.mode === "mcq" ? "Choose the best answer." : "Answer in your own words."}
      </p>
      <h2 className="mt-2 text-2xl leading-snug font-semibold tracking-tight">
        {card.question.question}
      </h2>

      {!practice.revealed && card.mode === "free" && (
        <textarea
          aria-label="Your answer"
          className={cn(field, "mt-5 min-h-36 p-3 text-base")}
          value={practice.answer}
          onChange={(event) => practice.setAnswer(event.target.value)}
          placeholder="Write your answer before revealing the explanation"
        />
      )}

      {card.mode === "mcq" && <ChoiceList card={card} practice={practice} />}

      {practice.revealed && <RevealPanel card={card} />}

      <div className="mt-5">
        {card.mode === "free" && !practice.revealed && (
          <button type="button" className={primaryButton} onClick={practice.reveal}>
            <Eye className="size-4" />
            Reveal answer
          </button>
        )}
        {card.mode === "free" && practice.revealed && (
          <>
            <p className="mb-3 text-sm font-medium">How close was your answer?</p>
            <SelfCheckButtons
              disabled={practice.saving}
              onChange={(check) => practice.saveUnderstanding(UNDERSTANDING_BY_CHECK[check])}
            />
          </>
        )}
        {card.mode === "mcq" && practice.mcqFeedback && (
          <button
            type="button"
            className={primaryButton}
            onClick={practice.advanceMcq}
            disabled={practice.saving}
          >
            {practice.saving ? "Saving…" : "Save and next"}
          </button>
        )}
      </div>

      {practice.error && (
        <p role="alert" className="mt-4 rounded-lg bg-danger/10 px-4 py-3 text-sm text-danger">
          {practice.error}
        </p>
      )}
    </section>
  );
}

function ChoiceList({ card, practice }: { card: PracticeCard; practice: PracticeCardState }) {
  const answered = practice.mcqFeedback !== null;

  return (
    <div className="mt-5 grid gap-2">
      {card.options.map((option) => {
        const isCorrect =
          answered && normalizeText(option) === normalizeText(card.question.expectedAnswer);
        const isWrong =
          practice.mcqFeedback === "wrong" && practice.selectedChoice === option && !isCorrect;
        return (
          <button
            key={option}
            type="button"
            className={cn(
              "flex items-start justify-between gap-4 rounded-lg border px-4 py-3 text-left text-base leading-relaxed transition-colors",
              isCorrect && "border-positive bg-positive/10",
              isWrong && "border-danger bg-danger/10",
              !isCorrect && !isWrong && "border-line bg-surface-2",
              answered && !isCorrect && !isWrong && "text-muted",
              !answered && "hover:bg-line",
            )}
            onClick={() => practice.chooseOption(option)}
            disabled={practice.saving || answered}
          >
            <InlineCodeText>{option}</InlineCodeText>
            {isCorrect && (
              <Check aria-label="Correct" className="mt-1 size-4 shrink-0 text-positive" />
            )}
            {isWrong && <X aria-label="Wrong" className="mt-1 size-4 shrink-0 text-danger" />}
          </button>
        );
      })}
    </div>
  );
}

function RevealPanel({ card }: { card: PracticeCard }) {
  return (
    <div className="mt-6 grid max-w-[76ch] gap-5">
      {card.mode === "free" && (
        <div>
          <h3 className="mb-1 text-base font-semibold">Expected answer</h3>
          <MarkdownText className="text-base leading-relaxed">
            {card.question.expectedAnswer}
          </MarkdownText>
        </div>
      )}
      {card.lesson.whenNotApplicable && (
        <div>
          <h3 className="mb-1 text-base font-semibold">When this does not apply</h3>
          <MarkdownText className="text-base leading-relaxed">
            {card.lesson.whenNotApplicable}
          </MarkdownText>
        </div>
      )}
    </div>
  );
}
