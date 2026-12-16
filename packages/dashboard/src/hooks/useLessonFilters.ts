import { useEffect, useState } from "react";
import { useLocation, useNavigationType, useSearchParams } from "react-router-dom";
import { filtersFromParams, filtersToParams, type LessonFilterState } from "@/lib/lesson-filters";

export function useLessonFilters() {
  const [searchParams, setSearchParams] = useSearchParams();
  const { key } = useLocation();
  const navigationType = useNavigationType();
  const [filters, setFilters] = useState(() => filtersFromParams(searchParams));

  // Our own writes use replace, so only links and back/forward may overwrite what is being typed.
  // biome-ignore lint/correctness/useExhaustiveDependencies: runs once per navigation
  useEffect(() => {
    if (navigationType !== "REPLACE") setFilters(filtersFromParams(searchParams));
  }, [key]);

  function updateFilters(changes: Partial<LessonFilterState>) {
    const next = { ...filters, ...changes };
    setFilters(next);
    setSearchParams(filtersToParams(next), { replace: true });
  }

  return { filters, updateFilters };
}
