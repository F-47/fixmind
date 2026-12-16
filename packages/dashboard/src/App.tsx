import { lazy, Suspense, useEffect } from "react";
import { BrowserRouter, Navigate, Route, Routes, useLocation } from "react-router-dom";
import { HomePage } from "@/components/home/HomePage";
import { DashboardNavbar } from "@/components/shared/DashboardNavbar";
import { PageLoading } from "@/components/shared/PageLoading";
import { DashboardDataProvider, useDashboardData } from "@/hooks/useDashboardData";

const LessonRoutePage = lazy(() =>
  import("@/components/lesson/LessonRoutePage").then((module) => ({
    default: module.LessonRoutePage,
  })),
);
const StatsPage = lazy(() =>
  import("@/components/stats/StatsPage").then((module) => ({ default: module.StatsPage })),
);
const SettingsPage = lazy(() =>
  import("@/components/settings/SettingsPage").then((module) => ({ default: module.SettingsPage })),
);
const PracticePage = lazy(() =>
  import("@/components/practice/PracticePage").then((module) => ({
    default: module.PracticePage,
  })),
);

function ScrollToTop() {
  const { pathname, search } = useLocation();
  const reviewing = new URLSearchParams(search).get("review");

  // biome-ignore lint/correctness/useExhaustiveDependencies: every dashboard navigation should reset scroll position
  useEffect(() => {
    window.scrollTo({ top: 0, behavior: "smooth" });
  }, [pathname, reviewing]);

  return null;
}

function AppRoutes() {
  const { saved } = useDashboardData();

  useEffect(() => {
    document.title = "fixmind - close the loop on AI bug fixes";
    document
      .querySelector('meta[name="description"]')
      ?.setAttribute(
        "content",
        "Fixmind is a local-first MCP server that turns every AI bug fix into a lesson you actually remember. Local by default, no account required.",
      );
  }, []);

  return (
    <>
      <ScrollToTop />
      <Suspense fallback={<PageLoading message="Loading..." />}>
        <Routes>
          <Route path="/" element={<HomePage />} />
          <Route path="/stats" element={<StatsPage />} />
          <Route path="/settings" element={<SettingsPage />} />
          <Route path="/practice" element={<PracticePage />} />
          <Route path="/lessons/:lessonId" element={<LessonRoutePage />} />
          <Route path="*" element={<Navigate replace to="/" />} />
        </Routes>
      </Suspense>

      {saved && (
        <div
          role="status"
          className="fixed right-6 bottom-6 rounded-lg border border-line bg-surface px-4 py-3 text-sm text-positive animate-fade-up"
        >
          Review saved
        </div>
      )}
    </>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <DashboardDataProvider>
        <DashboardNavbar />
        <AppRoutes />
      </DashboardDataProvider>
    </BrowserRouter>
  );
}
