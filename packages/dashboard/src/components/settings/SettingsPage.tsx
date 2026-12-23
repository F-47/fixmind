import { useEffect } from "react";
import { BackupSection } from "@/components/settings/BackupSection";
import { PracticeSection } from "@/components/settings/PracticeSection";
import { SyncSection } from "@/components/settings/SyncSection";
import { pageMain, pageTitle } from "@/components/shared/layoutStyles";
import { PageLoading } from "@/components/shared/PageLoading";
import { useDashboardData } from "@/hooks/useDashboardData";

export function SettingsPage() {
  const {
    data,
    error,
    refreshing,
    syncMeta,
    loadDashboardData,
    refreshDashboard,
    resetAll,
    setDailyReviewLimit,
  } = useDashboardData();

  useEffect(() => {
    void loadDashboardData();
  }, [loadDashboardData]);

  if (!data) return <PageLoading message={error || "Loading settings..."} />;

  return (
    <main className={pageMain}>
      <h1 className={`${pageTitle} mb-6`}>Settings</h1>
      <div className="grid gap-6">
        <PracticeSection dailyLimit={data.review.dailyLimit} setDailyLimit={setDailyReviewLimit} />
        <SyncSection syncMeta={syncMeta} refreshing={refreshing} onRefresh={refreshDashboard} />
        {data.summary.total > 0 && (
          <BackupSection totalLessons={data.summary.total} resetAll={resetAll} />
        )}
      </div>
    </main>
  );
}
