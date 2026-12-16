import { Search } from "lucide-react";
import { cn } from "@/components/shared/cn";
import { field } from "@/components/shared/controlStyles";

interface Props {
  query: string;
  onQuery(value: string): void;
}

export function Filters({ query, onQuery }: Props) {
  return (
    <div className="relative">
      <Search
        aria-hidden="true"
        className="pointer-events-none absolute top-1/2 left-4 size-5 -translate-y-1/2 text-muted"
      />
      <input
        id="lesson-search"
        type="search"
        aria-label="Search lessons"
        className={cn(field, "py-3 pr-4 pl-12 text-base")}
        value={query}
        onChange={(event) => onQuery(event.target.value)}
        placeholder="Search titles, files, concepts, tools, tags..."
      />
    </div>
  );
}
