import { ChevronDown } from "lucide-react";
import { cn } from "@/components/shared/cn";
import { field } from "@/components/shared/controlStyles";

interface SelectInputProps {
  value: string;
  onChange(value: string): void;
  options: ReadonlyArray<readonly [string, string]>;
  ariaLabel: string;
  id?: string;
  highlighted?: boolean;
  className?: string;
}

export function SelectInput({
  value,
  onChange,
  options,
  ariaLabel,
  id,
  highlighted = false,
  className,
}: SelectInputProps) {
  return (
    <div className={cn("relative", className)}>
      <select
        value={value}
        id={id}
        aria-label={ariaLabel}
        className={cn(field, "appearance-none pr-9")}
        onChange={(event) => onChange(event.target.value)}
      >
        {options.map(([optionValue, optionLabel]) => (
          <option key={optionValue} value={optionValue}>
            {optionLabel}
          </option>
        ))}
      </select>
      <ChevronDown
        aria-hidden="true"
        className={cn(
          "pointer-events-none absolute right-3 top-1/2 size-3.5 -translate-y-1/2 text-muted",
          highlighted && "text-ink/70",
        )}
      />
    </div>
  );
}
