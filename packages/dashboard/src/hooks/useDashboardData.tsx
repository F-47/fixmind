import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  deleteLesson,
  loadDashboard,
  resetAllLessons,
  saveDailyReviewLimit,
  saveReview,
  spreadBacklog,
  syncRun,
  syncStatus,
} from "@/lib/api";
import type { BacklogSpread, DashboardData, SyncMeta, Understanding } from "@/lib/types";

function syncMetaFromError(caught: unknown, previous?: SyncMeta | null): SyncMeta {
  const message = caught instanceof Error ? caught.message : String(caught);
  return {
    loggedIn: previous?.loggedIn ?? false,
    syncEnabled: false,
    needsReauth: previous?.needsReauth,
    email: previous?.email,
    lastPushedAt: previous?.lastPushedAt,
    lastPulledAt: previous?.lastPulledAt,
    lastSuccessfulSyncAt: previous?.lastSuccessfulSyncAt,
    pendingPushCount: previous?.pendingPushCount ?? 0,
    checkError: message,
    lastSyncError: message,
    health: {
      state: "unavailable",
      reason: message,
      nextAction:
        "Use Check again to check this device after the local Fixmind service is reachable.",
    },
  };
}

interface DashboardDataContextValue {
  data: DashboardData | null;
  error: string;
  refreshing: boolean;
  saved: boolean;
  syncMeta: SyncMeta | null;
  loadDashboardData(): Promise<void>;
  refreshDashboard(): Promise<boolean>;
  submitReview(
    lessonId: string,
    answers: Record<string, string>,
    understanding: Understanding,
  ): Promise<void>;
  removeLesson(lessonId: string): Promise<void>;
  resetAll(): Promise<void>;
  spreadDueLessons(): Promise<BacklogSpread>;
  setDailyReviewLimit(limit: number): Promise<void>;
}

const DashboardDataContext = createContext<DashboardDataContextValue | null>(null);

export function DashboardDataProvider({ children }: { children: ReactNode }) {
  const [data, setData] = useState<DashboardData | null>(null);
  const [error, setError] = useState("");
  const [refreshing, setRefreshing] = useState(false);
  const [saved, setSaved] = useState(false);
  const [syncMeta, setSyncMeta] = useState<SyncMeta | null>(null);
  const savedTimerRef = useRef<number | null>(null);
  const latestLoadRef = useRef(0);

  const loadDashboardData = useCallback(async (): Promise<void> => {
    const load = ++latestLoadRef.current;
    try {
      const loaded = await loadDashboard();
      if (load !== latestLoadRef.current) return;
      setData(loaded);
      setError("");
    } catch (caught) {
      if (load !== latestLoadRef.current) return;
      setError(caught instanceof Error ? caught.message : String(caught));
    }
  }, []);

  const refreshDashboard = useCallback(async (): Promise<boolean> => {
    setRefreshing(true);
    let synced = false;
    try {
      const status = await syncStatus();
      setSyncMeta(status);
      if (status.syncEnabled) {
        await syncRun();
        setSyncMeta(await syncStatus());
        synced = true;
      }
    } catch (caught) {
      setSyncMeta((previous) => syncMetaFromError(caught, previous));
    }
    try {
      await loadDashboardData();
    } finally {
      setRefreshing(false);
    }
    return synced;
  }, [loadDashboardData]);

  const submitReview = useCallback(
    async (
      lessonId: string,
      answers: Record<string, string>,
      understanding: Understanding,
    ): Promise<void> => {
      await saveReview(lessonId, answers, understanding);
      await loadDashboardData();
      setSaved(true);
      if (savedTimerRef.current) window.clearTimeout(savedTimerRef.current);
      savedTimerRef.current = window.setTimeout(() => setSaved(false), 1800);
    },
    [loadDashboardData],
  );

  const removeLesson = useCallback(
    async (lessonId: string): Promise<void> => {
      await deleteLesson(lessonId);
      await loadDashboardData();
    },
    [loadDashboardData],
  );

  const resetAll = useCallback(async (): Promise<void> => {
    await resetAllLessons();
    await loadDashboardData();
  }, [loadDashboardData]);

  const spreadDueLessons = useCallback(async (): Promise<BacklogSpread> => {
    const spread = await spreadBacklog();
    await loadDashboardData();
    return spread;
  }, [loadDashboardData]);

  const setDailyReviewLimit = useCallback(
    async (limit: number): Promise<void> => {
      await saveDailyReviewLimit(limit);
      await loadDashboardData();
    },
    [loadDashboardData],
  );

  useEffect(() => {
    syncStatus()
      .then(setSyncMeta)
      .catch((caught) => setSyncMeta((previous) => syncMetaFromError(caught, previous)));
    return () => {
      if (savedTimerRef.current) window.clearTimeout(savedTimerRef.current);
    };
  }, []);

  const value = useMemo<DashboardDataContextValue>(
    () => ({
      data,
      error,
      refreshing,
      saved,
      syncMeta,
      loadDashboardData,
      refreshDashboard,
      submitReview,
      removeLesson,
      resetAll,
      spreadDueLessons,
      setDailyReviewLimit,
    }),
    [
      data,
      error,
      refreshing,
      saved,
      syncMeta,
      loadDashboardData,
      refreshDashboard,
      submitReview,
      removeLesson,
      resetAll,
      spreadDueLessons,
      setDailyReviewLimit,
    ],
  );

  return <DashboardDataContext.Provider value={value}>{children}</DashboardDataContext.Provider>;
}

export function useDashboardData() {
  const value = useContext(DashboardDataContext);
  if (!value) {
    throw new Error("useDashboardData must be used within DashboardDataProvider.");
  }
  return value;
}
