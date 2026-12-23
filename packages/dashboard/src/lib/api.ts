import type { BacklogSpread, DashboardData, SyncMeta, Understanding } from "./types";

const SYNC_REQUEST_TIMEOUT_MS = 12_000;

async function requestOk(
  input: RequestInfo | URL,
  init?: RequestInit,
  fallback = "Request failed.",
  timeoutMs?: number,
): Promise<Response> {
  const response = await fetchWithTimeout(input, init, timeoutMs);
  if (!response.ok) {
    const result = await response.json().catch(() => ({}) as { error?: string });
    throw new Error(result.error ?? fallback);
  }
  return response;
}

async function requestJson<T>(
  input: RequestInfo | URL,
  init?: RequestInit,
  fallback = "Request failed.",
  timeoutMs?: number,
): Promise<T> {
  const response = await requestOk(input, init, fallback, timeoutMs);
  return response.json() as Promise<T>;
}

async function fetchWithTimeout(
  input: RequestInfo | URL,
  init?: RequestInit,
  timeoutMs?: number,
): Promise<Response> {
  const authenticatedInit = withDesktopSession(init);
  if (!timeoutMs) return fetch(input, authenticatedInit);

  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(input, { ...authenticatedInit, signal: controller.signal });
  } catch (caught) {
    if (caught instanceof DOMException && caught.name === "AbortError") {
      throw new Error("The request timed out. Try again.");
    }
    throw caught;
  } finally {
    window.clearTimeout(timeout);
  }
}

const SESSION_TOKEN_KEY = "fixmind.sessionToken";
let sessionTokenFallback: string | undefined;

export function captureSessionTokenFromUrl(): void {
  const match = /^#token=([0-9a-f]{64})$/.exec(window.location.hash);
  if (!match) return;
  try {
    window.sessionStorage.setItem(SESSION_TOKEN_KEY, match[1]);
  } catch {
    sessionTokenFallback = match[1];
  }
  window.history.replaceState(
    window.history.state,
    "",
    window.location.pathname + window.location.search,
  );
}

function currentSessionToken(): string | undefined {
  try {
    return window.sessionStorage.getItem(SESSION_TOKEN_KEY) ?? sessionTokenFallback;
  } catch {
    return sessionTokenFallback;
  }
}

function withDesktopSession(init: RequestInit = {}): RequestInit {
  const token = currentSessionToken();
  if (!token) return init;
  const headers = new Headers(init.headers);
  headers.set("Authorization", `Bearer ${token}`);
  return { ...init, headers };
}

export async function loadDashboard(): Promise<DashboardData> {
  return requestJson<DashboardData>("/api/dashboard", undefined, "Could not load lessons.");
}

export async function saveReview(
  lessonId: string,
  answers: Record<string, string>,
  understanding: Understanding,
): Promise<void> {
  await requestOk(
    `/api/lessons/${encodeURIComponent(lessonId)}/review`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ answers, understanding }),
    },
    "Could not save review.",
  );
}

export async function deleteLesson(lessonId: string): Promise<void> {
  await requestOk(
    `/api/lessons/${encodeURIComponent(lessonId)}`,
    { method: "DELETE" },
    "Could not delete lesson.",
  );
}

export async function downloadExport(format: "json" | "md"): Promise<void> {
  const response = await fetchWithTimeout(`/api/export?format=${format}`);
  if (!response.ok) throw new Error("Could not export lessons.");
  const downloadUrl = URL.createObjectURL(await response.blob());
  const anchor = document.createElement("a");
  anchor.href = downloadUrl;
  anchor.download = `fixmind-lessons.${format}`;
  anchor.click();
  URL.revokeObjectURL(downloadUrl);
}

export async function spreadBacklog(): Promise<BacklogSpread> {
  return requestJson<BacklogSpread>(
    "/api/review/spread",
    { method: "POST" },
    "Could not spread the backlog.",
  );
}

export async function saveDailyReviewLimit(dailyReviewLimit: number): Promise<void> {
  await requestOk(
    "/api/settings/daily-review-limit",
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ dailyReviewLimit }),
    },
    "Could not save the daily limit.",
  );
}

export async function resetAllLessons(): Promise<void> {
  await requestOk("/api/reset", { method: "POST" }, "Could not reset lessons.");
}

export async function syncRun(): Promise<{ pushed: number; pulled: number; applied: number }> {
  return requestJson<{ pushed: number; pulled: number; applied: number }>(
    "/api/sync/run",
    { method: "POST" },
    "Could not run sync.",
    SYNC_REQUEST_TIMEOUT_MS,
  );
}

export async function syncStatus(): Promise<SyncMeta> {
  return requestJson<SyncMeta>(
    "/api/sync/status",
    undefined,
    "Could not load sync status.",
    SYNC_REQUEST_TIMEOUT_MS,
  );
}
