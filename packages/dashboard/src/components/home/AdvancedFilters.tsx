import { ChevronDown, SlidersHorizontal } from "lucide-react";
import { useId } from "react";
import { field } from "@/components/shared/controlStyles";
import { SelectInput } from "@/components/shared/SelectInput";
import {
  DATE_OPTIONS,
  type DateFilter,
  LEARNING_STATE_OPTIONS,
  type LessonFilterState,
  type LessonStatusFilter,
  STATUS_OPTIONS,
  UNDERSTANDING_OPTIONS,
  type UnderstandingFilter,
} from "@/lib/lesson-filters";

interface Props {
  state: LessonFilterState;
  onChange(changes: Partial<LessonFilterState>): void;
  options: { models: FilterOption[]; concepts: string[]; patterns: string[]; files: string[] };
  open: boolean;
  onToggleOpen(open: boolean): void;
}

export function AdvancedFilters({ state, onChange, options, open, onToggleOpen }: Props) {
  return (
    <details
      open={open}
      className="group"
      onToggle={(event) => onToggleOpen(event.currentTarget.open)}
    >
      <summary className="inline-flex cursor-pointer list-none items-center gap-1.5 text-sm text-muted transition-colors hover:text-ink">
        <SlidersHorizontal className="size-4" />
        More filters
        <ChevronDown className="size-4 transition-transform group-open:rotate-180" />
      </summary>

      <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        <FilterSelect
          label="Model"
          value={state.client}
          onChange={(value) => onChange({ client: value })}
          options={options.models}
        />
        <FilterSelect
          label="Learning state"
          value={state.learningState}
          onChange={(value) =>
            onChange({ learningState: value as LessonFilterState["learningState"] })
          }
          options={LEARNING_STATE_OPTIONS}
        />
        <FilterSelect
          label="Understanding"
          value={state.understanding}
          onChange={(value) => onChange({ understanding: value as UnderstandingFilter })}
          options={UNDERSTANDING_OPTIONS}
        />
        <FilterSelect
          label="Date"
          value={state.date}
          onChange={(value) => onChange({ date: value as DateFilter })}
          options={DATE_OPTIONS}
        />
        <FilterSelect
          label="Status"
          value={state.status}
          onChange={(value) => onChange({ status: value as LessonStatusFilter })}
          options={STATUS_OPTIONS}
        />
      </div>

      <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <FieldInput
          label="Concept"
          value={state.concept}
          placeholder="hydration timing, null guard..."
          listId="concept-options"
          onChange={(value) => onChange({ concept: value })}
        />
        <FieldInput
          label="Pattern"
          value={state.pattern}
          placeholder="stale closure, async timing..."
          listId="pattern-options"
          onChange={(value) => onChange({ pattern: value })}
        />
        <FieldInput
          label="File"
          value={state.file}
          placeholder="app.tsx, storage.ts..."
          listId="file-options"
          onChange={(value) => onChange({ file: value })}
        />
      </div>

      <datalist id="concept-options">
        {options.concepts.map((option) => (
          <option key={option} value={option} />
        ))}
      </datalist>
      <datalist id="pattern-options">
        {options.patterns.map((option) => (
          <option key={option} value={option} />
        ))}
      </datalist>
      <datalist id="file-options">
        {options.files.map((option) => (
          <option key={option} value={option} />
        ))}
      </datalist>
    </details>
  );
}

type FilterOption = [string, string];

function FieldInput({
  label,
  value,
  placeholder,
  listId,
  onChange,
}: {
  label: string;
  value: string;
  placeholder: string;
  listId: string;
  onChange(value: string): void;
}) {
  return (
    <label className="grid gap-1.5">
      <span className="text-[13px] text-muted">{label}</span>
      <input
        list={listId}
        className={field}
        placeholder={placeholder}
        value={value}
        onChange={(event) => onChange(event.target.value)}
      />
    </label>
  );
}

function FilterSelect({
  label,
  value,
  onChange,
  options,
}: {
  label: string;
  value: string;
  onChange(value: string): void;
  options: Array<[string, string]>;
}) {
  const selectId = useId();

  return (
    <label htmlFor={selectId} className="grid gap-1.5">
      <span className="text-[13px] text-muted">{label}</span>
      <SelectInput
        id={selectId}
        value={value}
        onChange={onChange}
        options={options}
        ariaLabel={label}
        highlighted={value !== "all"}
      />
    </label>
  );
}
