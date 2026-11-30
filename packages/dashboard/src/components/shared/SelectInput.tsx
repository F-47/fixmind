import { ChevronDown } from "lucide-react";
import { cn } from "@/components/shared/cn";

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
        className={cn(
          "w-full appearance-none rounded-xl border border-line bg-page/80 px-3.5 py-2.5 pr-10 text-sm font-medium text-ink outline-none transition-all",
          "shadow-[0_1px_0_rgba(255,255,255,0.03)] hover:border-accent/30 hover:bg-page focus:border-accent/60 focus:bg-page focus:shadow-[0_0_0_3px_rgba(0,0,0,0.06)]",
        )}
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
          "pointer-events-none absolute right-3 top-1/2 size-3.5 -translate-y-1/2 text-muted transition-transform duration-150",
          highlighted && "text-ink/70",
        )}
      />
    </div>
  );
}
