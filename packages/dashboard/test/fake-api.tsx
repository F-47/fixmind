import { render } from "@testing-library/react";
import type { ReactElement } from "react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { vi } from "vitest";
import { DashboardDataProvider } from "@/hooks/useDashboardData";
import type { DashboardData, SyncMeta } from "@/lib/types";

export interface FakeApi {
  data: DashboardData;
  calls: Array<{ method: string; path: string; body?: unknown }>;
  spreadResult: { moved: number; days: number };
}

const LOCAL_SYNC: SyncMeta = {
  loggedIn: false,
  syncEnabled: false,
  pendingPushCount: 0,
  health: { state: "local_only", nextAction: "" },
};

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function refreshReview(data: DashboardData): void {
  data.review.remainingToday = Math.max(0, data.review.dailyLimit - data.review.reviewedToday);
  data.summary.due = data.due.length;
}

export function installFakeApi(initial: DashboardData): FakeApi {
  const api: FakeApi = {
    data: structuredClone(initial),
    calls: [],
    spreadResult: { moved: 0, days: 0 },
  };

  vi.stubGlobal("fetch", async (input: RequestInfo | URL, init: RequestInit = {}) => {
    const url = new URL(String(input), "http://localhost");
    const method = init.method ?? "GET";
    const body = typeof init.body === "string" ? JSON.parse(init.body) : undefined;
    api.calls.push({ method, path: url.pathname, body });
    const { data } = api;

    if (method === "GET" && url.pathname === "/api/dashboard") return json(structuredClone(data));
    if (method === "GET" && url.pathname === "/api/sync/status") return json(LOCAL_SYNC);

    if (method === "POST" && url.pathname === "/api/review/spread") {
      const moved = data.due.splice(data.review.remainingToday);
      refreshReview(data);
      const days = Math.ceil(moved.length / data.review.dailyLimit);
      api.spreadResult = { moved: moved.length, days };
      return json({ changes: moved.map((lesson) => ({ id: lesson.id, nextReviewAt: "" })), days });
    }

    if (method === "POST" && url.pathname === "/api/settings/daily-review-limit") {
      const limit = body?.dailyReviewLimit;
      if (!Number.isInteger(limit) || limit < 1 || limit > 500) {
        return json({ error: "The daily review limit must be a whole number from 1 to 500." }, 400);
      }
      data.review.dailyLimit = limit;
      refreshReview(data);
      return json({ dailyReviewLimit: limit });
    }

    const review = url.pathname.match(/^\/api\/lessons\/([^/]+)\/review$/);
    if (method === "POST" && review) {
      const id = decodeURIComponent(review[1]);
      data.due = data.due.filter((lesson) => lesson.id !== id);
      data.review.reviewedToday += 1;
      refreshReview(data);
      return json(data.lessons.find((lesson) => lesson.id === id));
    }

    const lesson = url.pathname.match(/^\/api\/lessons\/([^/]+)$/);
    if (method === "DELETE" && lesson) {
      const id = decodeURIComponent(lesson[1]);
      data.lessons = data.lessons.filter((item) => item.id !== id);
      data.due = data.due.filter((item) => item.id !== id);
      refreshReview(data);
      return json({ ok: true });
    }

    return json({ error: `Unhandled ${method} ${url.pathname}` }, 404);
  });

  return api;
}

export function renderPage(path: string, routes: Record<string, ReactElement>) {
  return render(
    <DashboardDataProvider>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          {Object.entries(routes).map(([routePath, element]) => (
            <Route key={routePath} path={routePath} element={element} />
          ))}
        </Routes>
      </MemoryRouter>
    </DashboardDataProvider>,
  );
}
