import { Check, Minus, X } from "lucide-react";
import { cn } from "@/components/shared/cn";
import { secondaryButton } from "@/components/shared/controlStyles";

export type SelfCheck = "got" | "partial" | "missed";

const CHOICES = [
  {
    value: "got",
    label: "Nailed it",
    icon: Check,
    tone: "text-positive",
    selected: "border-positive",
  },
  { value: "partial", label: "Partly", icon: Minus, tone: "text-warn", selected: "border-warn" },
  { value: "missed", label: "Missed it", icon: X, tone: "text-danger", selected: "border-danger" },
] as const;

interface Props {
  value?: SelfCheck;
  disabled?: boolean;
  onChange(value: SelfCheck): void;
}

export function SelfCheckButtons({ value, disabled = false, onChange }: Props) {
  return (
    <div className="flex flex-wrap gap-2">
      {CHOICES.map((choice) => (
        <button
          key={choice.value}
          type="button"
          aria-pressed={value === choice.value}
          disabled={disabled}
          className={cn(secondaryButton, value === choice.value && choice.selected)}
          onClick={() => onChange(choice.value)}
        >
          <choice.icon className={cn("size-4", choice.tone)} />
          {choice.label}
        </button>
      ))}
    </div>
  );
}
