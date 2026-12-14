import { useEffect, useState } from "react";
import { type PracticeCard, scorePracticeResult } from "@/lib/practice";
import type { Understanding } from "@/lib/types";

export type PracticeMcqFeedback = "correct" | "wrong" | null;

export interface PracticeCardState {
  answer: string;
  setAnswer(value: string): void;
  revealed: boolean;
  reveal(): void;
  selectedChoice: string;
  chooseOption(option: string): void;
  mcqFeedback: PracticeMcqFeedback;
  saving: boolean;
  error: string;
  saveUnderstanding(result: Understanding): void;
  advanceMcq(): void;
}

export function usePracticeCard(
  card: PracticeCard | null,
  submitReview: (
    lessonId: string,
    answers: Record<string, string>,
    result: Understanding,
  ) => Promise<void>,
  onCardDone: () => void,
): PracticeCardState {
  const [answer, setAnswer] = useState("");
  const [revealed, setRevealed] = useState(false);
  const [selectedChoice, setSelectedChoice] = useState("");
  const [mcqFeedback, setMcqFeedback] = useState<PracticeMcqFeedback>(null);
  const [mcqResult, setMcqResult] = useState<Understanding | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  // biome-ignore lint/correctness/useExhaustiveDependencies: each card starts with fresh answer state
  useEffect(() => {
    setAnswer("");
    setRevealed(false);
    setSelectedChoice("");
    setMcqFeedback(null);
    setMcqResult(null);
    setError("");
  }, [card?.lesson.id]);

  async function save(result: Understanding, submittedAnswer: string): Promise<void> {
    if (!card || saving) return;
    if (!submittedAnswer.trim()) {
      setError(
        card.mode === "mcq"
          ? "Pick an answer before saving."
          : "Write a short answer before saving.",
      );
      return;
    }
    setSaving(true);
    setError("");
    try {
      await submitReview(card.lesson.id, { [card.question.id]: submittedAnswer }, result);
      onCardDone();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : String(caught));
    } finally {
      setSaving(false);
    }
  }

  function chooseOption(option: string): void {
    if (card?.mode !== "mcq" || saving || mcqFeedback) return;
    const result = scorePracticeResult(option, card.question.expectedAnswer);
    setSelectedChoice(option);
    setRevealed(true);
    setMcqResult(result);
    setMcqFeedback(result === "understood" ? "correct" : "wrong");
    setError("");
  }

  return {
    answer,
    setAnswer,
    revealed,
    reveal: () => setRevealed(true),
    selectedChoice,
    chooseOption,
    mcqFeedback,
    saving,
    error,
    saveUnderstanding: (result) => void save(result, answer),
    advanceMcq: () => {
      if (card?.mode === "mcq" && mcqResult) void save(mcqResult, selectedChoice);
    },
  };
}
