import { CalendarCheck } from "lucide-react";
import { type FormEvent, useId, useState } from "react";
import { cn } from "@/components/shared/cn";
import { field, secondaryButton } from "@/components/shared/controlStyles";
import { panel, sectionTitle } from "@/components/shared/layoutStyles";
import { useAsyncAction } from "@/hooks/useAsyncAction";

const MAX_DAILY_LIMIT = 500;

interface Props {
  dailyLimit: number;
  setDailyLimit(limit: number): Promise<void>;
}

export function PracticeSection({ dailyLimit, setDailyLimit }: Props) {
  const inputId = useId();
  const [value, setValue] = useState(String(dailyLimit));
  const [saved, setSaved] = useState(false);
  const saving = useAsyncAction();
  const parsed = Number(value);
  const valid = Number.isInteger(parsed) && parsed >= 1 && parsed <= MAX_DAILY_LIMIT;

  function submit(event: FormEvent) {
    event.preventDefault();
    if (!valid) return;
    setSaved(false);
    void saving.run(async () => {
      await setDailyLimit(parsed);
      setSaved(true);
    });
  }

  return (
    <section className={panel}>
      <h2 className={sectionTitle}>
        <CalendarCheck className="size-5 text-muted" />
        Practice
      </h2>
      <p className="mt-1 text-base leading-relaxed text-muted">
        How many lessons Practice gives you each day. Anything else that&rsquo;s due waits until
        tomorrow, unless you choose to keep going.
      </p>
      <form className="mt-4 flex flex-wrap items-end gap-2" onSubmit={submit}>
        <label htmlFor={inputId} className="grid gap-1 text-sm">
          Lessons per day
          <input
            id={inputId}
            type="number"
            min={1}
            max={MAX_DAILY_LIMIT}
            step={1}
            className={cn(field, "w-28")}
            value={value}
            onChange={(event) => {
              setValue(event.target.value);
              setSaved(false);
            }}
          />
        </label>
        <button
          type="submit"
          className={secondaryButton}
          disabled={!valid || parsed === dailyLimit || saving.running}
        >
          {saving.running ? "Saving…" : "Save"}
        </button>
        {saved && <span className="pb-2 text-sm text-muted">Saved.</span>}
      </form>
      {!valid && (
        <p className="mt-2 text-sm text-danger">
          Enter a whole number from 1 to {MAX_DAILY_LIMIT}.
        </p>
      )}
      {saving.error && <p className="mt-2 text-sm text-danger">{saving.error}</p>}
    </section>
  );
}
