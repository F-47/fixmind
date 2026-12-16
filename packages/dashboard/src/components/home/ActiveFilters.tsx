import { X } from "lucide-react";
import { textButton } from "@/components/shared/controlStyles";
import { formatToolName, formatWeek } from "@/lib/format";
import {
  DATE_OPTIONS,
  DEFAULT_LESSON_FILTERS,
  hasActiveFilters,
  LEARNING_STATE_OPTIONS,
  type LessonFilterState,
  STATUS_OPTIONS,
  UNDERSTANDING_OPTIONS,
} from "@/lib/lesson-filters";

interface Props {
  filters: LessonFilterState;
  shown: number;
  total: number;
  onChange(changes: Partial<LessonFilterState>): void;
}

const optionLabel = (options: ReadonlyArray<readonly [string, string]>, value: string) =>
  options.find(([option]) => option === value)?.[1] ?? value;

const CHIP_LABELS: Record<keyof LessonFilterState, (value: string) => string> = {
  query: (value) => `Search: ${value}`,
  week: (value) => `Week of ${formatWeek(value)}`,
  client: (value) => `Model: ${formatToolName(value)}`,
  learningState: (value) => optionLabel(LEARNING_STATE_OPTIONS, value),
  understanding: (value) => `Understanding: ${optionLabel(UNDERSTANDING_OPTIONS, value)}`,
  date: (value) => optionLabel(DATE_OPTIONS, value),
  status: (value) => `Status: ${optionLabel(STATUS_OPTIONS, value)}`,
  concept: (value) => `Concept: ${value}`,
  pattern: (value) => `Pattern: ${value}`,
  file: (value) => `File: ${value}`,
};

export function ActiveFilters({ filters, shown, total, onChange }: Props) {
  if (!hasActiveFilters(filters)) return null;

  const activeKeys = (Object.keys(CHIP_LABELS) as Array<keyof LessonFilterState>).filter(
    (key) => filters[key] !== DEFAULT_LESSON_FILTERS[key],
  );

  return (
    <div className="mt-6 flex flex-wrap items-center gap-x-3 gap-y-2">
      <p role="status" className="text-base font-medium tabular-nums">
        Showing {shown} of {total} lessons
      </p>
      {activeKeys.map((key) => {
        const label = CHIP_LABELS[key](filters[key]);
        return (
          <button
            key={key}
            type="button"
            aria-label={`Remove filter: ${label}`}
            className="inline-flex items-center gap-1.5 rounded-lg bg-accent/20 px-2.5 py-1.5 text-sm font-medium text-ink transition-colors hover:bg-accent/35"
            onClick={() => onChange({ [key]: DEFAULT_LESSON_FILTERS[key] })}
          >
            {label}
            <X className="size-4 text-accent" />
          </button>
        );
      })}
      <button type="button" className={textButton} onClick={() => onChange(DEFAULT_LESSON_FILTERS)}>
        Clear all
      </button>
    </div>
  );
}
