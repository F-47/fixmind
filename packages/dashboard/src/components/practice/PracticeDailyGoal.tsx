import { Link } from "react-router-dom";
import { primaryButton, secondaryButton } from "@/components/shared/controlStyles";
import { pageMain, pageTitle } from "@/components/shared/layoutStyles";

interface Props {
  finishedNow: number;
  dailyLimit: number;
  stillDue: number;
  onKeepGoing(): void;
}

export function PracticeDailyGoal({ finishedNow, dailyLimit, stillDue, onKeepGoing }: Props) {
  return (
    <main className={pageMain}>
      <h1 className={pageTitle}>Today&rsquo;s practice is done</h1>
      <p className="mt-2 max-w-[60ch] text-base leading-relaxed text-muted">
        {finishedNow > 0
          ? `You finished ${finishedNow} ${finishedNow === 1 ? "card" : "cards"} and reached today's limit of ${dailyLimit}.`
          : `You've already reached today's limit of ${dailyLimit} ${dailyLimit === 1 ? "review" : "reviews"}.`}{" "}
        {stillDue} more {stillDue === 1 ? "lesson is" : "lessons are"} due. They&rsquo;ll be here
        tomorrow, or you can keep going now.
      </p>
      <div className="mt-6 flex flex-wrap gap-2">
        <Link to="/" className={primaryButton}>
          Back to lessons
        </Link>
        <button type="button" className={secondaryButton} onClick={onKeepGoing}>
          Keep going ({Math.min(dailyLimit, stillDue)} more)
        </button>
      </div>
    </main>
  );
}
