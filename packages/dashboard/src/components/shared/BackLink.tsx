import { ArrowLeft } from "lucide-react";
import { Link } from "react-router-dom";

export function BackLink() {
  return (
    <Link
      to="/"
      className="inline-flex items-center gap-1.5 text-sm text-muted transition-colors hover:text-ink"
    >
      <ArrowLeft className="size-4" />
      All lessons
    </Link>
  );
}
