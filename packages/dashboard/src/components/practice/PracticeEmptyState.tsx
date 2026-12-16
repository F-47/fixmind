import { Link } from "react-router-dom";
import { primaryButton } from "@/components/shared/controlStyles";
import { pageMain, pageTitle } from "@/components/shared/layoutStyles";

export function PracticeEmptyState() {
  return (
    <main className={pageMain}>
      <h1 className={pageTitle}>Nothing to practice right now</h1>
      <p className="mt-2 max-w-[60ch] text-base leading-relaxed text-muted">
        Practice uses lessons that are due for review. When one is due, its questions show up here.
      </p>
      <Link to="/" className={`${primaryButton} mt-6`}>
        Back to lessons
      </Link>
    </main>
  );
}
