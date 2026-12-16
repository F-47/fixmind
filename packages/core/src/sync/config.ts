import fs from "node:fs";
import path from "node:path";
import { dataDirectory } from "../paths.js";

export interface SyncConfig {
  supabaseUrl: string;
  supabaseAnonKey: string;
  email: string;
  userId: string;
  accessToken: string;
  refreshToken: string;
  salt: string;
  keyBase64: string;
  keyId?: string;
  entitled?: boolean;
  lastPushedAt?: string;
  lastPulledAt?: string;
  lastSuccessfulSyncAt?: string;
  lastSyncError?: string;
  remoteSnapshots?: Record<string, string>;
}

export function syncConfigPath(): string {
  return path.join(dataDirectory(), "sync.json");
}

export function readSyncConfig(): SyncConfig | undefined {
  const file = syncConfigPath();
  if (!fs.existsSync(file)) return undefined;
  return JSON.parse(fs.readFileSync(file, "utf8")) as SyncConfig;
}

export function writeSyncConfig(config: SyncConfig): void {
  fs.mkdirSync(path.dirname(syncConfigPath()), { recursive: true, mode: 0o700 });
  fs.writeFileSync(syncConfigPath(), `${JSON.stringify(config, null, 2)}\n`, {
    encoding: "utf8",
    mode: 0o600,
  });
  fs.chmodSync(syncConfigPath(), 0o600);
}

export function requireSyncConfig(): SyncConfig {
  const config = readSyncConfig();
  if (!config) throw new Error("Not logged in to sync. Run `npx fixmind login` first.");
  return config;
}

function updateSyncConfig(mutator: (config: SyncConfig) => SyncConfig): SyncConfig | undefined {
  const config = readSyncConfig();
  if (!config) return undefined;
  const next = mutator(config);
  writeSyncConfig(next);
  return next;
}

export function clearSyncConfig(): void {
  fs.rmSync(syncConfigPath(), { force: true });
}

export function patchSyncConfig(patch: Partial<SyncConfig>): void {
  updateSyncConfig((config) => ({ ...config, ...patch }));
}

export function markSyncSuccess(extra: Partial<SyncConfig> = {}): void {
  updateSyncConfig((config) => ({
    ...config,
    ...extra,
    lastSuccessfulSyncAt: new Date().toISOString(),
    lastSyncError: undefined,
  }));
}

export function markSyncError(error: unknown): void {
  const message = error instanceof Error ? error.message : String(error);
  updateSyncConfig((config) => ({ ...config, lastSyncError: message }));
}
