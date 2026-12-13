import { execFile } from "node:child_process";
import http, { type IncomingMessage, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import path from "node:path";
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
import { createLessonStore, type LessonStore } from "./storage/index.js";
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
  const { autoPullOnStart, scheduleAutoPush } = await import("./sync/index.js");
  await autoPullOnStart(store);
  scheduleAutoPush(store);
  const server = http.createServer((request, response) => {
    void handleRequest(
      store,
      lessons,
      path.resolve(options.dashboardDirectory ?? DEFAULT_DASHBOARD_DIRECTORY),
      options.sessionToken ?? process.env.FIXMIND_SESSION_TOKEN,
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
  if (options.open !== false) openBrowser(url);

  return {
    url,
    async close() {
      await new Promise<void>((resolve, reject) => {
        server.close((error) => (error ? reject(error) : resolve()));
      });
      if (ownsStore) store.close();
    },
  };
}

async function handleRequest(
  store: LessonStore,
  lessons: Lessons,
  dashboardDirectory: string,
  sessionToken: string | undefined,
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
      sendJson(response, 401, { error: "Unauthorized." });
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
      const etag = dashboardEtag(store.contentVersion(new Date()));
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
        buildDashboardData(all, visible, store.due(), store.conceptStats().slice(0, 10)),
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

    if (request.method === "POST" && url.pathname === "/api/reset") {
      lessons.reset();
      sendJson(response, 200, { ok: true });
      return;
    }

    if (request.method === "POST" && url.pathname === "/api/sync/pull") {
      const { createSyncEngine } = await import("./sync/index.js");
      try {
        const result = await withDashboardSyncTimeout(() => createSyncEngine(store).pull());
        sendJson(response, 200, result);
      } catch (error) {
        sendJson(response, 400, { error: clientErrorMessage(error) });
      }
      return;
    }

    if (request.method === "POST" && url.pathname === "/api/sync/run") {
      const { createSyncEngine } = await import("./sync/index.js");
      try {
        const result = await withDashboardSyncTimeout(() => createSyncEngine(store).run());
        sendJson(response, 200, result);
      } catch (error) {
        sendJson(response, 400, { error: clientErrorMessage(error) });
      }
      return;
    }

    if (request.method === "GET" && url.pathname === "/api/sync/status") {
      const { createSyncEngine } = await import("./sync/index.js");
      sendJson(
        response,
        200,
        await withDashboardSyncTimeout(() => createSyncEngine(store).status()),
      );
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

function authorizeApiRequest(request: IncomingMessage, sessionToken: string | undefined): boolean {
  if (!sessionToken) return true;
  return request.headers.authorization === `Bearer ${sessionToken}`;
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
  store: LessonStore,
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

function openBrowser(url: string): void {
  const command =
    process.platform === "win32"
      ? { file: "cmd", args: ["/c", "start", "", url] }
      : process.platform === "darwin"
        ? { file: "open", args: [url] }
        : { file: "xdg-open", args: [url] };
  execFile(command.file, command.args, { windowsHide: true }, () => undefined);
}

async function withDashboardSyncTimeout<T>(operation: () => Promise<T>): Promise<T> {
  return Promise.race([
    operation(),
    new Promise<never>((_, reject) =>
      setTimeout(() => reject(new Error("Sync timed out. Try again.")), DASHBOARD_SYNC_TIMEOUT_MS),
    ),
  ]);
}
