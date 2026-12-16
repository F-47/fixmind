import { BookOpen, Brain, ChartColumn, Settings } from "lucide-react";
import { NavLink } from "react-router-dom";
import { AppUpdateDialog } from "@/components/shared/AppUpdateDialog";
import { cn } from "@/components/shared/cn";
import { pageContainer } from "@/components/shared/layoutStyles";
import { useDashboardData } from "@/hooks/useDashboardData";

const navLinkClass = ({ isActive }: { isActive: boolean }) =>
  cn(
    "inline-flex items-center gap-2 py-2 text-sm transition-colors",
    isActive ? "text-ink" : "text-muted hover:text-ink",
  );

const navIconClass = "size-4 max-sm:hidden";

export function DashboardNavbar() {
  const { data } = useDashboardData();
  const dueCount = data?.due.length ?? 0;

  return (
    <header className="sticky top-0 z-30 border-b border-line bg-page">
      <div className={cn(pageContainer, "flex items-center justify-between gap-4 py-3")}>
        <NavLink to="/" className="flex items-center gap-2 font-mono text-sm font-medium text-ink">
          {/* biome-ignore lint/performance/noImgElement: this Vite app does not provide Next.js image optimization */}
          <img alt="" aria-hidden="true" className="size-6 shrink-0" src="/logo.jpeg" />
          <span className="max-sm:sr-only">fixmind</span>
        </NavLink>

        <nav className="flex items-center gap-5 sm:gap-6">
          <NavLink to="/" end className={navLinkClass}>
            <BookOpen className={navIconClass} />
            Lessons
          </NavLink>
          <NavLink to="/practice" className={navLinkClass}>
            <Brain className={navIconClass} />
            Practice
            {dueCount > 0 && <span className="text-warn tabular-nums">{dueCount} due</span>}
          </NavLink>
          <NavLink to="/stats" className={navLinkClass}>
            <ChartColumn className={navIconClass} />
            Stats
          </NavLink>
          <NavLink to="/settings" className={navLinkClass}>
            <Settings className={navIconClass} />
            Settings
          </NavLink>
          <AppUpdateDialog />
        </nav>
      </div>
    </header>
  );
}
