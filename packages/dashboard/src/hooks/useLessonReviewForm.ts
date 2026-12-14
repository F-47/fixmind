import { useEffect, useState } from "react";
import type { SelfCheck } from "@/components/lesson/LessonRecallBlock";
import type { Understanding } from "@/lib/types";

export interface LessonReviewForm {
  answer(key: string): string;
  setAnswer(key: string, value: string): void;
  isRevealed(key: string): boolean;
  toggleReveal(key: string): void;
  selfCheck(key: string): SelfCheck | undefined;
  setSelfCheck(key: string, value: SelfCheck): void;
  understanding: Understanding | "";
  setUnderstanding(value: Understanding | ""): void;
  error: string;
  saving: boolean;
  submit(): Promise<void>;
}

export function useLessonReviewForm(
  formKey: string,
  onSave: (answers: Record<string, string>, understanding: Understanding) => Promise<void>,
): LessonReviewForm {
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [revealed, setRevealed] = useState<Record<string, boolean>>({});
  const [selfChecks, setSelfChecks] = useState<Record<string, SelfCheck>>({});
  const [understanding, setUnderstanding] = useState<Understanding | "">("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  // biome-ignore lint/correctness/useExhaustiveDependencies: a new lesson or mode starts a fresh review form
  useEffect(() => {
    setAnswers({});
    setRevealed({});
    setSelfChecks({});
    setUnderstanding("");
    setError("");
  }, [formKey]);

  async function submit() {
    if (saving) return;
    if (!understanding) {
      setError("Choose how well you understand the lesson.");
      return;
    }
    setSaving(true);
    try {
      await onSave(answers, understanding);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : String(caught));
    } finally {
      setSaving(false);
    }
  }

  return {
    answer: (key) => answers[key] ?? "",
    setAnswer: (key, value) => setAnswers((prev) => ({ ...prev, [key]: value })),
    isRevealed: (key) => Boolean(revealed[key]),
    toggleReveal: (key) => setRevealed((prev) => ({ ...prev, [key]: !prev[key] })),
    selfCheck: (key) => selfChecks[key],
    setSelfCheck: (key, value) => setSelfChecks((prev) => ({ ...prev, [key]: value })),
    understanding,
    setUnderstanding,
    error,
    saving,
    submit,
  };
}
