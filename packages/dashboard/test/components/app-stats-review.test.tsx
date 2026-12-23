import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import App from "@/App";
import { LessonRoutePage } from "@/components/lesson/LessonRoutePage";
import { SyncSection } from "@/components/settings/SyncSection";
import { captureSessionTokenFromUrl, loadDashboard } from "@/lib/api";
import type { SyncMeta } from "@/lib/types";
import { installFakeApi, renderPage } from "../fake-api";
import { makeData, makeLesson } from "../fixtures";

describe("app shell", () => {
  it("navigates between pages from the navbar and shows the due count", async () => {
    const user = userEvent.setup();
    const lessons = [
      makeLesson({ id: "a", title: "Cleanup bug", mistakePattern: "Missing cleanup" }),
      makeLesson({ id: "b", title: "Closure bug", understanding: "understood" }),
    ];
    const data = makeData(lessons, { due: [lessons[0]] });
    data.patterns = [{ name: "Missing cleanup", count: 1 }];
    data.summary.understood = 1;
    installFakeApi(data);
    window.history.pushState({}, "", "/");

    render(<App />);

    expect(await screen.findByRole("heading", { name: /Your lessons/ })).toBeVisible();
    await user.click(screen.getByRole("link", { name: /Stats/ }));
    expect(await screen.findByRole("heading", { name: "Stats" })).toBeVisible();
    expect(screen.getByText(/1 of 2 lessons learned/)).toBeVisible();
    expect(screen.getByText("Patterns to work on")).toBeVisible();

    await user.click(screen.getByRole("link", { name: /Settings/ }));
    expect(await screen.findByRole("heading", { name: "Settings" })).toBeVisible();
  });

  it("sends unknown routes back to the lesson list", async () => {
    installFakeApi(makeData([makeLesson()], { due: [] }));
    window.history.pushState({}, "", "/does-not-exist");

    render(<App />);

    expect(await screen.findByRole("heading", { name: /Your lessons/ })).toBeVisible();
    expect(window.location.pathname).toBe("/");
  });
});

describe("lesson review mode", () => {
  it("collects answers and a result, saves the review and returns home", async () => {
    const user = userEvent.setup();
    const lesson = makeLesson({
      id: "review-me",
      title: "Review me",
      badCodeExample: "useEffect(() => { start(); });",
      goodCodeExample: "useEffect(() => { start(); return stop; });",
    });
    const api = installFakeApi(makeData([lesson]));
    renderPage("/lessons/review-me?review=1", {
      "/lessons/:lessonId": <LessonRoutePage />,
      "/": <p>Home page</p>,
    });

    await user.type(await screen.findByLabelText("Answer to question 1"), "Return a cleanup");
    await user.selectOptions(screen.getByLabelText("Review result"), "understood");
    await user.click(screen.getByRole("button", { name: "Save review" }));

    expect(await screen.findByText("Home page")).toBeVisible();
    expect(api.calls).toContainEqual(
      expect.objectContaining({
        path: "/api/lessons/review-me/review",
        body: expect.objectContaining({ understanding: "understood" }),
      }),
    );
  });

  it("says when a lesson no longer exists", async () => {
    installFakeApi(makeData([makeLesson()], { due: [] }));
    renderPage("/lessons/missing", { "/lessons/:lessonId": <LessonRoutePage /> });

    expect(await screen.findByRole("heading", { name: "Lesson not found" })).toBeVisible();
  });
});

describe("sync settings", () => {
  const base: SyncMeta = {
    loggedIn: true,
    syncEnabled: true,
    email: "dev@example.com",
    pendingPushCount: 0,
    lastSuccessfulSyncAt: "2026-12-23T10:00:00Z",
    health: { state: "up_to_date", nextAction: "" },
  };

  it("offers a sync action and shows the account when sync is set up", async () => {
    const user = userEvent.setup();
    const onRefresh = vi.fn(async () => true);
    render(<SyncSection syncMeta={base} refreshing={false} onRefresh={onRefresh} />);

    expect(screen.getByText("dev@example.com")).toBeVisible();
    const buttons = screen.getAllByRole("button");
    await user.click(buttons[0]);
    expect(onRefresh).toHaveBeenCalledOnce();
  });

  it("asks to sign in again when the session expired", () => {
    render(
      <SyncSection
        syncMeta={{ ...base, needsReauth: true, health: { state: "needs_reauth", nextAction: "" } }}
        refreshing={false}
        onRefresh={async () => false}
      />,
    );

    expect(screen.getByText(/fixmind login/)).toBeVisible();
  });
});

describe("api client", () => {
  it("takes the session token from the URL, removes it, and sends it on requests", async () => {
    const token = "a".repeat(64);
    window.history.pushState({}, "", `/practice#token=${token}`);
    const fetchMock = vi.fn(async (_input: RequestInfo | URL, _init?: RequestInit) =>
      Response.json(makeData([])),
    );
    vi.stubGlobal("fetch", fetchMock);

    captureSessionTokenFromUrl();
    await loadDashboard();

    expect(window.location.hash).toBe("");
    expect(window.location.pathname).toBe("/practice");
    const init = fetchMock.mock.calls[0][1];
    expect(new Headers(init?.headers).get("Authorization")).toBe(`Bearer ${token}`);
  });

  it("surfaces the server's error message", async () => {
    vi.stubGlobal("fetch", async () =>
      Response.json({ error: "Database is locked." }, { status: 500 }),
    );

    await expect(loadDashboard()).rejects.toThrow("Database is locked.");
  });
});
