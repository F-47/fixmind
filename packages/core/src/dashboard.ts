import { randomBytes, timingSafeEqual } from "node:crypto";
import http, { type IncomingMessage, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import path from "node:path";
import { openInBrowser } from "./browser.js";
import { readConfig, setDailyReviewLimit } from "./config.js";
import { buildDashboardData } from "./dashboard-data.js";
import {
  clientErrorMessage,
  dashboardEtag,
  positiveIntParam,
  readJson,
  sendDownload,
  sendJson,
  serveDashboardAsset,
} from "./dashboard-http.js";
import { lessonsToJson, lessonsToMarkdown } from "./export.js";
import type { LessonAnswers, Lessons } from "./lessons/index.js";
import { createLessons, pushInBackground } from "./lessons/index.js";
import { startOfLocalDay } from "./review-plan.js";
import { createLessonStore, type LessonReader, type LessonStore } from "./storage/index.js";
import type { SyncEngine } from "./sync/index.js";
import type { Understanding } from "./types.js";
import { isRecord } from "./utils.js";

export interface DashboardOptions {
  port?: number;
  open?: boolean;
  store?: LessonStore;
  dashboardDirectory?: string;
  sessionToken?: string;
  onLessonChange?: () => void;
}

export interface DashboardHandle {
  url: string;
  openUrl: string;
  sessionToken: string;
  close(): Promise<void>;
}

const HOST = "127.0.0.1";
const DEFAULT_DASHBOARD_DIRECTORY = path.resolve(
  path.dirname(process.argv[1] ?? process.execPath),
  "../dashboard",
);
const DASHBOARD_SYNC_TIMEOUT_MS = 12_000;

export async function startDashboard(options: DashboardOptions = {}): Promise<DashboardHandle> {
  const store = options.store ?? createLessonStore();
  const ownsStore = !options.store;
  const lessons = createLessons({
    store,
    onChange: options.onLessonChange ?? pushInBackground(store),
  });
  const { autoPullOnStart, createSyncEngine, scheduleAutoPush } = await import("./sync/index.js");
  scheduleAutoPush(store);
  const sync = createSyncEngine(store);
  const sessionToken =
    options.sessionToken || process.env.FIXMIND_SESSION_TOKEN || randomBytes(32).toString("hex");
  const server = http.createServer((request, response) => {
    void handleRequest(
      store,
      lessons,
      sync,
      path.resolve(options.dashboardDirectory ?? DEFAULT_DASHBOARD_DIRECTORY),
      sessionToken,
      request,
      response,
    );
  });

  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(options.port ?? 4317, HOST, resolve);
  });
  const address = server.address() as AddressInfo;
  const url = `http://${HOST}:${address.port}`;
  const openUrl = `${url}/#token=${encodeURIComponent(sessionToken)}`;
  const startupPull = autoPullOnStart(store);
  if (options.open !== false) openInBrowser(openUrl);

  return {
    url,
    openUrl,
    sessionToken,
    async close() {
      await new Promise<void>((resolve, reject) => {
        server.close((error) => (error ? reject(error) : resolve()));
        server.closeAllConnections();
      });
      await startupPull;
      if (ownsStore) store.close();
    },
  };
}

async function handleRequest(
  store: LessonReader,
  lessons: Lessons,
  sync: SyncEngine,
  dashboardDirectory: string,
  sessionToken: string,
  request: IncomingMessage,
  response: ServerResponse,
): Promise<void> {
  try {
    if (!hasTrustedHost(request)) {
      sendJson(response, 403, { error: "Untrusted request host." });
      return;
    }
    const url = new URL(request.url ?? "/", `http://${HOST}`);
    if (request.method === "GET" && url.pathname === "/api/health") {
      sendJson(response, 200, { service: "fixmind-dashboard" });
      return;
    }
    if (url.pathname.startsWith("/api/") && !authorizeApiRequest(request, sessionToken)) {
      sendJson(response, 401, {
        error:
          "Unauthorized. Open the dashboard from the link that `fixmind dashboard` printed in your terminal.",
      });
      return;
    }
    if (url.pathname.startsWith("/api/") && !hasTrustedOrigin(request)) {
      sendJson(response, 403, { error: "Untrusted request origin." });
      return;
    }
    if (request.method === "GET" && url.pathname === "/api/dashboard") {
      const limit = positiveIntParam(url.searchParams, "limit", 1);
      const offset = positiveIntParam(url.searchParams, "offset", 0);
      const paginated = limit !== undefined || offset !== undefined;
      const now = new Date();
      const dailyLimit = readConfig().dailyReviewLimit;
      const today = startOfLocalDay(now);
      const reviewedToday = store.reviewsSince(today);
      const etag = dashboardEtag(
        [store.contentVersion(now), today.toISOString(), dailyLimit, reviewedToday].join(":"),
      );
      const requestTag = request.headers["if-none-match"];
      const incomingTag = Array.isArray(requestTag) ? requestTag[0] : requestTag;

      if (!paginated && incomingTag === etag) {
        response.writeHead(304, { ETag: etag, "Cache-Control": "no-cache" });
        response.end();
        return;
      }

      const all = store.list(Number.MAX_SAFE_INTEGER);
      const visible = paginated
        ? all.slice(offset ?? 0, limit !== undefined ? (offset ?? 0) + limit : undefined)
        : all;
      sendJson(
        response,
        200,
        buildDashboardData(all, visible, store.due(now), store.conceptStats().slice(0, 10), now, {
          reviewedToday,
          dailyLimit,
        }),
        paginated ? undefined : { ETag: etag, "Cache-Control": "no-cache" },
      );
      return;
    }

    if (request.method === "GET" && url.pathname === "/api/export") {
      const format = url.searchParams.get("format") === "md" ? "md" : "json";
      const lessons = store.list(Number.MAX_SAFE_INTEGER);
      const content = format === "md" ? lessonsToMarkdown(lessons) : lessonsToJson(lessons);
      const date = new Date().toISOString().slice(0, 10);
      sendDownload(
        response,
        content,
        `fixmind-lessons-${date}.${format}`,
        format === "md" ? "text/markdown; charset=utf-8" : "application/json; charset=utf-8",
      );
      return;
    }

    if (request.method === "POST" && url.pathname === "/api/review/spread") {
      sendJson(response, 200, lessons.spreadBacklog(readConfig().dailyReviewLimit));
      return;
    }

    if (request.method === "POST" && url.pathname === "/api/settings/daily-review-limit") {
      const body = await readJson(request);
      setDailyReviewLimit(
        typeof body.dailyReviewLimit === "number" ? body.dailyReviewLimit : Number.NaN,
      );
      sendJson(response, 200, { dailyReviewLimit: readConfig().dailyReviewLimit });
      return;
    }

    if (request.method === "POST" && url.pathname === "/api/reset") {
      lessons.reset();
      sendJson(response, 200, { ok: true });
      return;
    }

    if (request.method === "POST" && url.pathname === "/api/sync/pull") {
      try {
        const result = await withDashboardSyncTimeout(() => sync.pull());
        sendJson(response, 200, result);
      } catch (error) {
        sendJson(response, 400, { error: clientErrorMessage(error) });
      }
      return;
    }

    if (request.method === "POST" && url.pathname === "/api/sync/run") {
      try {
        const result = await withDashboardSyncTimeout(() => sync.run());
        sendJson(response, 200, result);
      } catch (error) {
        sendJson(response, 400, { error: clientErrorMessage(error) });
      }
      return;
    }

    if (request.method === "GET" && url.pathname === "/api/sync/status") {
      sendJson(response, 200, await withDashboardSyncTimeout(() => sync.status()));
      return;
    }

    const reviewMatch =
      request.method === "POST" && url.pathname.match(/^\/api\/lessons\/([^/]+)\/review$/);
    if (reviewMatch) {
      await saveReview(store, lessons, decodeURIComponent(reviewMatch[1]), request, response);
      return;
    }
    const deleteMatch =
      request.method === "DELETE" && url.pathname.match(/^\/api\/lessons\/([^/]+)$/);
    if (deleteMatch) {
      const existed = lessons.delete(decodeURIComponent(deleteMatch[1]));
      sendJson(
        response,
        existed ? 200 : 404,
        existed ? { ok: true } : { error: "Lesson not found." },
      );
      return;
    }
    if (request.method === "GET") {
      serveDashboardAsset(dashboardDirectory, url.pathname, response);
      return;
    }
    sendJson(response, 404, { error: "Not found." });
  } catch (error) {
    sendJson(response, 400, { error: clientErrorMessage(error) });
  }
}

function authorizeApiRequest(request: IncomingMessage, sessionToken: string): boolean {
  const presented = Buffer.from(request.headers.authorization ?? "");
  const expected = Buffer.from(`Bearer ${sessionToken}`);
  return presented.length === expected.length && timingSafeEqual(presented, expected);
}

const TRUSTED_HOSTNAMES = new Set([HOST, "localhost"]);

function hasTrustedHost(request: IncomingMessage): boolean {
  const host = request.headers.host;
  if (!host) return false;
  const match = /^([^:]+)(?::\d+)?$/.exec(host);
  return match !== null && TRUSTED_HOSTNAMES.has(match[1].toLowerCase());
}

function hasTrustedOrigin(request: IncomingMessage): boolean {
  const origin = request.headers.origin;
  if (!origin) return true;
  const host = request.headers.host;
  return host !== undefined && origin === `http://${host}` && hasTrustedHost(request);
}

async function saveReview(
  store: LessonReader,
  lessons: Lessons,
  lessonId: string,
  request: IncomingMessage,
  response: ServerResponse,
): Promise<void> {
  const lesson = store.get(lessonId);
  if (!lesson) {
    sendJson(response, 404, { error: "Lesson not found." });
    return;
  }

  const body = await readJson(request);
  const understanding = validateUnderstanding(body.understanding);
  sendJson(response, 200, lessons.review(lesson.id, submittedAnswers(body.answers), understanding));
}

function submittedAnswers(value: unknown): LessonAnswers {
  if (!isRecord(value)) return {};
  return Object.fromEntries(
    Object.entries(value).filter(
      (entry): entry is [string, string] => typeof entry[1] === "string",
    ),
  );
}

function validateUnderstanding(value: unknown): Understanding {
  if (value === "understood" || value === "partial" || value === "copied_blindly") return value;
  throw new Error("Choose an understanding level.");
}

async function withDashboardSyncTimeout<T>(operation: () => Promise<T>): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(
      () =>
        reject(
          new Error("Sync timed out. It may still finish in the background; check again shortly."),
        ),
      DASHBOARD_SYNC_TIMEOUT_MS,
    );
  });
  try {
    return await Promise.race([operation(), timeout]);
  } finally {
    clearTimeout(timer);
  }
}
