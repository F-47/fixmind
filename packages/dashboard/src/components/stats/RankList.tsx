import { Link } from "react-router-dom";
import type { RankedItem } from "@/lib/types";

interface Props {
  items: RankedItem[];
  filterName: "pattern" | "concept" | "model";
  formatName?: (name: string) => string;
  limit?: number;
}

export function RankList({ items, filterName, formatName = (name) => name, limit = 8 }: Props) {
  if (!items.length) {
    return <p className="text-sm text-muted">More lessons are needed to show a pattern.</p>;
  }

  return (
    <ul className="divide-y divide-line text-sm">
      {items.slice(0, limit).map((item) => (
        <li key={item.name}>
          <Link
            to={`/?${new URLSearchParams({ [filterName]: item.name })}`}
            className="flex items-baseline justify-between gap-3 py-2 transition-colors hover:text-accent"
          >
            <span className="truncate">{formatName(item.name)}</span>
            <span className="shrink-0 text-muted tabular-nums">{item.count}</span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
