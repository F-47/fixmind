import { cn } from "@/components/shared/cn";
import type { PracticeMode } from "@/lib/types";

interface Props {
  mode: PracticeMode;
  canUseMultipleChoice: boolean;
  onModeChange(mode: PracticeMode): void;
}

const MODES: Array<{ value: PracticeMode; label: string }> = [
  { value: "mixed", label: "Mixed" },
  { value: "mcq", label: "Multiple choice" },
  { value: "free", label: "Free response" },
];

export function PracticeModeSelector({ mode, canUseMultipleChoice, onModeChange }: Props) {
  const isUnavailable = (value: PracticeMode) => value === "mcq" && !canUseMultipleChoice;

  return (
    <fieldset className="flex rounded-lg border border-line bg-surface p-1">
      <legend className="sr-only">Question type</legend>
      {MODES.map(({ value, label }) => (
        <button
          key={value}
          type="button"
          aria-pressed={mode === value}
          disabled={isUnavailable(value)}
          title={
            isUnavailable(value) ? "Needs at least 3 lessons with different answers" : undefined
          }
          className={cn(
            "rounded-md px-3 py-1.5 text-sm transition-colors disabled:cursor-not-allowed disabled:opacity-50",
            mode === value ? "bg-line font-medium text-ink" : "text-muted hover:text-ink",
          )}
          onClick={() => onModeChange(value)}
        >
          {label}
        </button>
      ))}
    </fieldset>
  );
}
