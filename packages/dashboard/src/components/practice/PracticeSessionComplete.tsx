import { Link } from "react-router-dom";
import { primaryButton, secondaryButton } from "@/components/shared/controlStyles";
import { pageMain, pageTitle } from "@/components/shared/layoutStyles";

interface Props {
  sessionTotal: number;
  onPracticeAgain(): void;
}

export function PracticeSessionComplete({ sessionTotal, onPracticeAgain }: Props) {
  return (
    <main className={pageMain}>
      <h1 className={pageTitle}>Practice complete</h1>
      <p className="mt-2 max-w-[60ch] text-base leading-relaxed text-muted">
        You finished {sessionTotal} practice {sessionTotal === 1 ? "card" : "cards"}, and your
        review schedule is updated.
      </p>
      <div className="mt-6 flex flex-wrap gap-2">
        <Link to="/" className={primaryButton}>
          Back to lessons
        </Link>
        <button type="button" className={secondaryButton} onClick={onPracticeAgain}>
          Practice again
        </button>
      </div>
    </main>
  );
}
