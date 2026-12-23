import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import type { DashboardData } from "../src/dashboard-data.js";
import { saveHydrationLesson, withDashboard } from "./helpers/dashboard.js";

async function loadData(dashboardUrl: string): Promise<{ data: DashboardData; etag: string }> {
  const response = await fetch(`${dashboardUrl}/api/dashboard`);
  assert.equal(response.status, 200);
  return {
    data: (await response.json()) as DashboardData,
    etag: response.headers.get("etag") ?? "",
  };
}

async function postJson(url: string, body: unknown): Promise<Response> {
  return fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

test("the dashboard reports today's reviews against the default daily limit", async () => {
  await withDashboard(async ({ dashboardUrl, savedId }) => {
    const before = await loadData(dashboardUrl);
    assert.deepEqual(before.data.review, { reviewedToday: 0, dailyLimit: 20, remainingToday: 20 });

    const review = await postJson(`${dashboardUrl}/api/lessons/${savedId}/review`, {
      understanding: "partial",
      answers: {},
    });
    assert.equal(review.status, 200);

    const after = await loadData(dashboardUrl);
    assert.deepEqual(after.data.review, { reviewedToday: 1, dailyLimit: 20, remainingToday: 19 });
    assert.notEqual(after.etag, before.etag);
  });
});

test("changing the daily limit saves it to the config file and changes the etag", async () => {
  await withDashboard(async ({ dashboardUrl, directory }) => {
    const before = await loadData(dashboardUrl);

    const saved = await postJson(`${dashboardUrl}/api/settings/daily-review-limit`, {
      dailyReviewLimit: 5,
    });
    assert.equal(saved.status, 200);
    assert.deepEqual(await saved.json(), { dailyReviewLimit: 5 });

    const config = JSON.parse(fs.readFileSync(path.join(directory, "config.json"), "utf8"));
    assert.equal(config.dailyReviewLimit, 5);

    const after = await loadData(dashboardUrl);
    assert.equal(after.data.review.dailyLimit, 5);
    assert.notEqual(after.etag, before.etag);
  });
});

test("the daily limit endpoint rejects anything but a whole number from 1 to 500", async () => {
  await withDashboard(async ({ dashboardUrl }) => {
    for (const dailyReviewLimit of [0, 501, 2.5, "5", null]) {
      const response = await postJson(`${dashboardUrl}/api/settings/daily-review-limit`, {
        dailyReviewLimit,
      });
      assert.equal(response.status, 400, `expected 400 for ${JSON.stringify(dailyReviewLimit)}`);
      assert.match(((await response.json()) as { error: string }).error, /whole number/);
    }
    assert.equal((await loadData(dashboardUrl)).data.review.dailyLimit, 20);
  });
});

test("spreading the backlog leaves the daily limit due and reports the move", async () => {
  await withDashboard(async ({ dashboardUrl, store }) => {
    for (let index = 0; index < 6; index += 1) {
      saveHydrationLesson(store, { title: `Overdue ${index}` });
    }
    await postJson(`${dashboardUrl}/api/settings/daily-review-limit`, { dailyReviewLimit: 3 });

    const response = await fetch(`${dashboardUrl}/api/review/spread`, { method: "POST" });
    assert.equal(response.status, 200);
    const spread = (await response.json()) as { changes: unknown[]; days: number };
    assert.equal(spread.changes.length, 4);
    assert.equal(spread.days, 2);

    assert.equal((await loadData(dashboardUrl)).data.due.length, 3);
  });
});

test("lessons that share a mistake pattern come back marked as repeats", async () => {
  await withDashboard(async ({ dashboardUrl, savedId, store }) => {
    const repeat = saveHydrationLesson(store, {
      title: "Hydration mismatch again",
      concepts: ["React hydration"],
    });

    const { data } = await loadData(dashboardUrl);
    const byId = new Map(data.lessons.map((lesson) => [lesson.id, lesson]));
    assert.deepEqual(byId.get(savedId)?.repeatOf, []);
    assert.deepEqual(byId.get(repeat.id)?.repeatOf, [savedId]);
  });
});
