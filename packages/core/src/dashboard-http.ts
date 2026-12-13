import { createHash } from "node:crypto";
import fs from "node:fs";
import type { IncomingMessage, ServerResponse } from "node:http";
import path from "node:path";
import { isRecord } from "./utils.js";

export async function readJson(request: IncomingMessage): Promise<Record<string, unknown>> {
  let raw = "";
  for await (const chunk of request) {
    raw += chunk.toString();
    if (raw.length > 1_000_000) throw new Error("Request body is too large.");
  }
  const parsed: unknown = JSON.parse(raw || "{}");
  if (!isRecord(parsed)) throw new Error("Expected a JSON object.");
  return parsed;
}

export function positiveIntParam(
  params: URLSearchParams,
  name: string,
  minimum: number,
): number | undefined {
  const raw = params.get(name);
  if (raw === null) return undefined;
  const parsed = Number(raw);
  if (!Number.isInteger(parsed) || parsed < minimum) {
    throw new Error(`?${name} must be an integer >= ${minimum}.`);
  }
  return parsed;
}

export function dashboardEtag(contentVersion: string): string {
  return `"${createHash("sha256").update(contentVersion).digest("hex").slice(0, 32)}"`;
}

export function clientErrorMessage(error: unknown): string {
  return error instanceof Error ? error.message : "Unexpected error.";
}

export function sendJson(
  response: ServerResponse,
  status: number,
  value: unknown,
  extraHeaders: Record<string, string> = {},
): void {
  send(response, status, "application/json; charset=utf-8", JSON.stringify(value), extraHeaders);
}

function send(
  response: ServerResponse,
  status: number,
  contentType: string,
  body: string,
  extraHeaders: Record<string, string> = {},
): void {
  response.writeHead(status, {
    "Content-Type": contentType,
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
    "Content-Security-Policy":
      "default-src 'self'; style-src 'self'; script-src 'self'; connect-src 'self'",
    ...extraHeaders,
  });
  response.end(body);
}

export function sendDownload(
  response: ServerResponse,
  body: string,
  filename: string,
  contentType: string,
): void {
  response.writeHead(200, {
    "Content-Type": contentType,
    "Content-Disposition": `attachment; filename="${filename}"`,
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
    "Content-Security-Policy":
      "default-src 'self'; style-src 'self'; script-src 'self'; connect-src 'self'",
  });
  response.end(body);
}

export function serveDashboardAsset(
  dashboardDirectory: string,
  requestPath: string,
  response: ServerResponse,
): void {
  const relativePath =
    requestPath === "/" ? "index.html" : decodeURIComponent(requestPath.slice(1));
  const filePath = path.resolve(dashboardDirectory, relativePath);
  if (
    !filePath.startsWith(`${dashboardDirectory}${path.sep}`) ||
    !fs.existsSync(filePath) ||
    !fs.statSync(filePath).isFile()
  ) {
    if (requestPath !== "/" && !path.extname(requestPath)) {
      serveFile(path.join(dashboardDirectory, "index.html"), response);
      return;
    }
    sendJson(response, 404, { error: "Dashboard asset not found." });
    return;
  }
  serveFile(filePath, response);
}

function serveFile(filePath: string, response: ServerResponse): void {
  if (!fs.existsSync(filePath)) {
    send(
      response,
      500,
      "text/plain; charset=utf-8",
      "Dashboard assets are missing. Run npm run build.",
    );
    return;
  }
  const contentType =
    new Map([
      [".html", "text/html; charset=utf-8"],
      [".js", "text/javascript; charset=utf-8"],
      [".css", "text/css; charset=utf-8"],
      [".json", "application/json; charset=utf-8"],
      [".svg", "image/svg+xml"],
      [".png", "image/png"],
      [".ico", "image/x-icon"],
    ]).get(path.extname(filePath).toLowerCase()) ?? "application/octet-stream";
  response.writeHead(200, {
    "Content-Type": contentType,
    "Cache-Control":
      path.basename(filePath) === "index.html" ? "no-store" : "public, max-age=31536000, immutable",
    "X-Content-Type-Options": "nosniff",
    "Content-Security-Policy":
      "default-src 'self'; style-src 'self'; script-src 'self'; connect-src 'self'",
  });
  fs.createReadStream(filePath).pipe(response);
}
