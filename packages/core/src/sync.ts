import fs from "node:fs";
import path from "node:path";
import { decrypt, deriveKey, encrypt, generateSalt, MIN_PASSPHRASE_LENGTH } from "./crypto.js";
import { dataDirectory } from "./paths.js";
import { type LessonStore, toSyncPayload } from "./storage.js";
import {
  createSupabaseBackend,
  PRICING_URL,
  type SessionTokens,
  type SyncBackend,
  type SyncRow,
} from "./sync-backend.js";
import type { Lesson } from "./types.js";

export type {
  Entitlement,
  SessionTokens,
  SyncBackend,
  SyncRow,
  SyncUserRecord,
} from "./sync-backend.js";

const VERIFIER_PLAINTEXT = "fixmind-sync-verify";

const REQUIRED_TEXT_FIELDS = [
  "id",
  "createdAt",
  "updatedAt",
  "tool",
  "projectPath",
  "title",
  "originalPrompt",
  "problem",
  "mistake",
  "rootCause",
  "fixSummary",
  "understanding",
  "nextReviewAt",
  "status",
] as const;
const OPTIONAL_TEXT_FIELDS = [
  "takeaway",
  "mistakePattern",
  "whenNotApplicable",
  "codeExample",
  "badCodeExample",
  "goodCodeExample",
  "codeExplanation",
  "practiceTask",
  "sourceDiff",
  "supersededBy",
  "supersedes",
  "supersedeReason",
  "context",
  "conceptExplanation",
  "howToSpot",
  "relatedPitfalls",
] as const;
const ARRAY_FIELDS = ["concepts", "filesChanged", "reviewQuestions", "tags"] as const;

export function isSyncedLesson(value: unknown): value is Lesson {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return false;
  const record = value as Record<string, unknown>;
  return (
    REQUIRED_TEXT_FIELDS.every((field) => typeof record[field] === "string") &&
    OPTIONAL_TEXT_FIELDS.every(
      (field) =>
        record[field] === undefined || record[field] === null || typeof record[field] === "string",
    ) &&
    ARRAY_FIELDS.every((field) => Array.isArray(record[field])) &&
    typeof record.reviewCount === "number" &&
    Number.isFinite(record.reviewCount)
  );
}
const EPOCH = "1970-01-01T00:00:00.000Z";

export { PRICING_URL };

interface SyncConfig {
  supabaseUrl: string;
  supabaseAnonKey: string;
  email: string;
  userId: string;
  accessToken: string;
  refreshToken: string;
  salt: string;
  keyBase64: string;
  entitled?: boolean;
  lastPushedAt?: string;
  lastPulledAt?: string;
  lastSuccessfulSyncAt?: string;
  lastSyncError?: string;
  remoteSnapshots?: Record<string, string>;
}

function syncConfigPath(): string {
  return path.join(dataDirectory(), "sync.json");
}

function readSyncConfig(): SyncConfig | undefined {
  const file = syncConfigPath();
  if (!fs.existsSync(file)) return undefined;
  return JSON.parse(fs.readFileSync(file, "utf8")) as SyncConfig;
}

function writeSyncConfig(config: SyncConfig): void {
  fs.mkdirSync(path.dirname(syncConfigPath()), { recursive: true, mode: 0o700 });
  fs.writeFileSync(syncConfigPath(), `${JSON.stringify(config, null, 2)}\n`, {
    encoding: "utf8",
    mode: 0o600,
  });
  fs.chmodSync(syncConfigPath(), 0o600);
}

export interface LoginResult {
  email: string;
  entitled: boolean;
  session: SessionTokens;
}

export interface GithubLoginResult {
  email: string;
  userId: string;
  session: SessionTokens;
}

export interface SyncEngine {
  login(params: {
    supabaseUrl: string;
    supabaseAnonKey: string;
    email: string;
    password: string;
    passphrase: string;
  }): Promise<LoginResult>;
  loginWithGithub(params: {
    supabaseUrl: string;
    supabaseAnonKey: string;
    onAuthUrl?: (url: string) => void;
  }): Promise<GithubLoginResult>;
  completeGithubLogin(params: {
    supabaseUrl: string;
    supabaseAnonKey: string;
    email: string;
    userId: string;
    session: SessionTokens;
    passphrase: string;
  }): Promise<LoginResult>;
  logout(): void;
  status(): Promise<SyncStatus>;
  push(): Promise<{ pushed: number }>;
  pull(): Promise<{ pulled: number; applied: number; skipped: number }>;
  run(): Promise<{ pushed: number; pulled: number; applied: number }>;
}

export interface SyncStatus {
  loggedIn: boolean;
  syncEnabled: boolean;
  needsReauth?: boolean;
  email?: string;
  lastPushedAt?: string;
  lastPulledAt?: string;
  lastSuccessfulSyncAt?: string;
  lastSyncError?: string;
  pendingPushCount: number;
  conflictCount: number;
}

const AUTO_SYNC_TIMEOUT_MS = 10_000;
const AUTO_PUSH_DEBOUNCE_MS = 2_000;

async function withTimeout<T>(promise: Promise<T>): Promise<T> {
  return Promise.race([
    promise,
    new Promise<never>((_, reject) =>
      setTimeout(() => reject(new Error("timed out")), AUTO_SYNC_TIMEOUT_MS),
    ),
  ]);
}

export async function autoPushAfterSave(store: LessonStore, backend?: SyncBackend): Promise<void> {
  const config = readSyncConfig();
  if (config?.entitled !== true) return;
  const engine = createSyncEngine(store, backend);
  if (!(await engine.status()).syncEnabled) return;
  try {
    await withTimeout(engine.push());
  } catch (error) {
    console.error(
      `fixmind: auto-sync push failed (will retry on the next save or \`npx fixmind sync push\`): ${error instanceof Error ? error.message : String(error)}`,
    );
  }
}

export async function autoPullOnStart(store: LessonStore): Promise<void> {
  const config = readSyncConfig();
  if (config?.entitled !== true) return;
  const engine = createSyncEngine(store);
  if (!(await engine.status()).syncEnabled) return;
  try {
    await withTimeout(engine.pull());
  } catch (error) {
    console.error(
      `fixmind: auto-sync pull failed (run \`npx fixmind sync pull\` manually): ${error instanceof Error ? error.message : String(error)}`,
    );
  }
}

export interface AutoPushHandle {
  flushed: Promise<void>;
}

let autoPushTimer: NodeJS.Timeout | undefined;
let autoPushChain: Promise<void> = Promise.resolve();
let scheduledFlush: Promise<void> = Promise.resolve();

export function scheduleAutoPush(
  store: LessonStore,
  options: { backend?: SyncBackend; debounceMs?: number } = {},
): AutoPushHandle {
  const config = readSyncConfig();
  if (config?.entitled !== true) return { flushed: Promise.resolve() };

  if (autoPushTimer === undefined) {
    const debounceMs = options.debounceMs ?? AUTO_PUSH_DEBOUNCE_MS;
    let resolveScheduled: () => void;
    scheduledFlush = new Promise<void>((resolve) => {
      resolveScheduled = resolve;
    });
    autoPushTimer = setTimeout(() => {
      autoPushTimer = undefined;
      autoPushChain = autoPushChain
        .then(() => autoPushAfterSave(store, options.backend))
        .catch((error: unknown) => {
          console.error(
            `fixmind: background auto-push failed unexpectedly: ${error instanceof Error ? error.message : String(error)}`,
          );
        })
        .then(() => resolveScheduled());
    }, debounceMs);
    autoPushTimer.unref();
  }
  return { flushed: scheduledFlush };
}

export function createSyncEngine(store: LessonStore, backend?: SyncBackend): SyncEngine {
  function requireConfig(): SyncConfig {
    const config = readSyncConfig();
    if (!config) throw new Error("Not logged in to sync. Run `npx fixmind login` first.");
    return config;
  }

  function isAuthError(error: unknown): boolean {
    const message = error instanceof Error ? error.message : String(error);
    return /invalid refresh token|refresh token not found|jwt expired|session not found/i.test(
      message,
    );
  }

  function backendFor(config: SyncConfig): SyncBackend {
    return backend ?? createSupabaseBackend(config.supabaseUrl, config.supabaseAnonKey);
  }

  async function pushPendingLessons(
    config: SyncConfig,
    activeBackend: SyncBackend,
    session: SessionTokens,
    key: Buffer,
  ): Promise<number> {
    const lessons = pendingLessons(config);
    if (lessons.length === 0) return 0;

    const rows: SyncRow[] = lessons.map((lesson) => {
      const { ciphertext, iv } = encrypt(JSON.stringify(toSyncPayload(lesson)), key);
      return { lessonId: lesson.id, ciphertext, iv, updatedAt: lesson.updatedAt };
    });
    await activeBackend.upsertLessons(config.userId, session, rows);

    const newest = lessons.reduce(
      // biome-ignore lint/complexity/useMathMinMax: updatedAt is an ISO string compared lexically; Math.max would coerce it to NaN.
      (max, lesson) => (lesson.updatedAt > max ? lesson.updatedAt : max),
      config.lastPushedAt ?? EPOCH,
    );
    const nextSnapshots = { ...(config.remoteSnapshots ?? {}) };
    for (const lesson of lessons) delete nextSnapshots[lesson.id];
    writeSyncConfig({
      ...config,
      lastPushedAt: newest,
      remoteSnapshots: nextSnapshots,
    });
    return lessons.length;
  }

  function updateSyncConfig(mutator: (config: SyncConfig) => SyncConfig): SyncConfig | undefined {
    const config = readSyncConfig();
    if (!config) return undefined;
    const next = mutator(config);
    writeSyncConfig(next);
    return next;
  }

  function markSyncSuccess(extra: Partial<SyncConfig> = {}): void {
    updateSyncConfig((config) => ({
      ...config,
      ...extra,
      lastSuccessfulSyncAt: new Date().toISOString(),
      lastSyncError: undefined,
    }));
  }

  function markSyncError(error: unknown): void {
    const message = error instanceof Error ? error.message : String(error);
    updateSyncConfig((config) => ({ ...config, lastSyncError: message }));
  }

  function pendingPushCount(config: SyncConfig): number {
    return pendingLessons(config).length;
  }

  function pendingLessons(config: SyncConfig): Lesson[] {
    const remoteSnapshots = config.remoteSnapshots ?? {};
    return store
      .updatedSince(config.lastPushedAt ?? EPOCH)
      .filter((lesson) => remoteSnapshots[lesson.id] !== lesson.updatedAt);
  }

  async function establishKey(
    activeBackend: SyncBackend,
    userId: string,
    sessionTokens: SessionTokens,
    passphrase: string,
    entitled: boolean,
  ): Promise<{ key: Buffer; salt: string }> {
    const record = await activeBackend.getUserRecord(userId, sessionTokens);
    if (record) {
      const key = deriveKey(passphrase, record.salt);
      let verified: string;
      try {
        verified = decrypt({ iv: record.verifierIv, ciphertext: record.verifierCiphertext }, key);
      } catch {
        throw new Error("Incorrect passphrase for this sync account.");
      }
      if (verified !== VERIFIER_PLAINTEXT)
        throw new Error("Incorrect passphrase for this sync account.");
      return { key, salt: record.salt };
    }

    const remoteSetup = async (key: Buffer, salt: string): Promise<void> => {
      if (!entitled) return;
      const verifier = encrypt(VERIFIER_PLAINTEXT, key);
      await activeBackend.createUserRecord(userId, sessionTokens, {
        salt,
        verifierCiphertext: verifier.ciphertext,
        verifierIv: verifier.iv,
      });
    };

    const local = readSyncConfig();
    if (local && local.userId === userId && local.salt && local.keyBase64) {
      const localKey = deriveKey(passphrase, local.salt);
      if (localKey.toString("base64") !== local.keyBase64) {
        throw new Error("Incorrect passphrase for this sync account.");
      }
      await remoteSetup(localKey, local.salt);
      return { key: localKey, salt: local.salt };
    }

    if ([...passphrase].length < MIN_PASSPHRASE_LENGTH) {
      throw new Error(
        `Choose a sync passphrase of at least ${MIN_PASSPHRASE_LENGTH} characters. A short phrase of a few words works well.`,
      );
    }
    const salt = generateSalt();
    const key = deriveKey(passphrase, salt);
    await remoteSetup(key, salt);
    return { key, salt };
  }

  async function isEntitled(
    activeBackend: SyncBackend,
    sessionTokens: SessionTokens,
  ): Promise<boolean> {
    const entitlement = await activeBackend.getEntitlement(sessionTokens);
    if (entitlement?.status !== "active") return false;
    if (!entitlement.currentPeriodEnd) return true;

    const expiresAt = Date.parse(entitlement.currentPeriodEnd);
    return Number.isFinite(expiresAt) && expiresAt > Date.now();
  }

  async function requireEntitlement(
    activeBackend: SyncBackend,
    sessionTokens: SessionTokens,
  ): Promise<void> {
    if (!(await isEntitled(activeBackend, sessionTokens))) {
      throw new Error(
        `Fixmind sync requires an active Pro or Team plan. Subscribe at ${PRICING_URL}, then run \`npx fixmind sync push\` (or \`pull\`) again.`,
      );
    }
  }

  async function ensureUserRecord(
    config: SyncConfig,
    activeBackend: SyncBackend,
    sessionTokens: SessionTokens,
    key: Buffer,
  ): Promise<void> {
    const record = await activeBackend.getUserRecord(config.userId, sessionTokens);
    if (!record) {
      const verifier = encrypt(VERIFIER_PLAINTEXT, key);
      await activeBackend.createUserRecord(config.userId, sessionTokens, {
        salt: config.salt,
        verifierCiphertext: verifier.ciphertext,
        verifierIv: verifier.iv,
      });
      return;
    }
    let verified: string | undefined;
    try {
      verified = decrypt({ iv: record.verifierIv, ciphertext: record.verifierCiphertext }, key);
    } catch {
      verified = undefined;
    }
    if (verified !== VERIFIER_PLAINTEXT) {
      throw new Error(
        "This machine's sync passphrase does not match the account. Run `npx fixmind login` again with your sync passphrase.",
      );
    }
  }

  async function completeLogin(params: {
    supabaseUrl: string;
    supabaseAnonKey: string;
    email: string;
    userId: string;
    session: SessionTokens;
    passphrase: string;
  }): Promise<LoginResult> {
    const activeBackend =
      backend ?? createSupabaseBackend(params.supabaseUrl, params.supabaseAnonKey);
    const entitled = await isEntitled(activeBackend, params.session);
    const { key, salt } = await establishKey(
      activeBackend,
      params.userId,
      params.session,
      params.passphrase,
      entitled,
    );

    writeSyncConfig({
      supabaseUrl: params.supabaseUrl,
      supabaseAnonKey: params.supabaseAnonKey,
      email: params.email,
      userId: params.userId,
      accessToken: params.session.accessToken,
      refreshToken: params.session.refreshToken,
      salt,
      keyBase64: key.toString("base64"),
      entitled,
      lastSyncError: undefined,
    });
    if (entitled) {
      try {
        const config = readSyncConfig();
        if (config)
          await withTimeout(pushPendingLessons(config, activeBackend, params.session, key));
      } catch (error) {
        console.error(
          `fixmind: initial sync push after login failed (run \`npx fixmind sync push\` manually): ${error instanceof Error ? error.message : String(error)}`,
        );
      }
    }
    return { email: params.email, entitled, session: params.session };
  }

  return {
    async login({ supabaseUrl, supabaseAnonKey, email, password, passphrase }) {
      const activeBackend = backend ?? createSupabaseBackend(supabaseUrl, supabaseAnonKey);

      let session: { userId: string; accessToken: string; refreshToken: string };
      try {
        session = await activeBackend.signIn(email, password);
      } catch {
        session = await activeBackend.signUp(email, password);
      }
      const sessionTokens: SessionTokens = {
        accessToken: session.accessToken,
        refreshToken: session.refreshToken,
      };
      return await completeLogin({
        supabaseUrl,
        supabaseAnonKey,
        email,
        userId: session.userId,
        session: sessionTokens,
        passphrase,
      });
    },

    async loginWithGithub({ supabaseUrl, supabaseAnonKey, onAuthUrl }) {
      const activeBackend = backend ?? createSupabaseBackend(supabaseUrl, supabaseAnonKey);
      const session = await activeBackend.signInWithGithub(onAuthUrl);
      return {
        email: session.email,
        userId: session.userId,
        session: { accessToken: session.accessToken, refreshToken: session.refreshToken },
      };
    },

    async completeGithubLogin({
      supabaseUrl,
      supabaseAnonKey,
      email,
      userId,
      session,
      passphrase,
    }) {
      return completeLogin({
        supabaseUrl,
        supabaseAnonKey,
        email,
        userId,
        session,
        passphrase,
      });
    },

    logout() {
      const file = syncConfigPath();
      if (fs.existsSync(file)) fs.rmSync(file);
    },

    async status() {
      const config = readSyncConfig();
      if (!config)
        return { loggedIn: false, syncEnabled: false, pendingPushCount: 0, conflictCount: 0 };
      const activeBackend = backendFor(config);
      const session: SessionTokens = {
        accessToken: config.accessToken,
        refreshToken: config.refreshToken,
      };
      try {
        await activeBackend.verifySession(session);
      } catch (error) {
        if (isAuthError(error)) {
          return {
            loggedIn: false,
            syncEnabled: false,
            needsReauth: true,
            email: config.email,
            lastPushedAt: config.lastPushedAt,
            lastPulledAt: config.lastPulledAt,
            lastSuccessfulSyncAt: config.lastSuccessfulSyncAt,
            lastSyncError: config.lastSyncError,
            pendingPushCount: pendingPushCount(config),
            conflictCount: 0,
          };
        }
        return {
          loggedIn: true,
          syncEnabled: false,
          email: config.email,
          lastPushedAt: config.lastPushedAt,
          lastPulledAt: config.lastPulledAt,
          lastSuccessfulSyncAt: config.lastSuccessfulSyncAt,
          lastSyncError: config.lastSyncError,
          pendingPushCount: pendingPushCount(config),
          conflictCount: 0,
        };
      }
      const syncEnabled = await isEntitled(activeBackend, session).catch(() => false);
      return {
        loggedIn: true,
        syncEnabled,
        email: config.email,
        lastPushedAt: config.lastPushedAt,
        lastPulledAt: config.lastPulledAt,
        lastSuccessfulSyncAt: config.lastSuccessfulSyncAt,
        lastSyncError: config.lastSyncError,
        pendingPushCount: pendingPushCount(config),
        conflictCount: 0,
      };
    },

    async push() {
      const config = requireConfig();
      const activeBackend = backendFor(config);
      const key = Buffer.from(config.keyBase64, "base64");
      const session: SessionTokens = {
        accessToken: config.accessToken,
        refreshToken: config.refreshToken,
      };
      try {
        await requireEntitlement(activeBackend, session);
        await ensureUserRecord(config, activeBackend, session, key);
        const pushed = await pushPendingLessons(config, activeBackend, session, key);
        markSyncSuccess();
        return { pushed };
      } catch (error) {
        markSyncError(error);
        throw error;
      }
    },

    async pull() {
      const config = requireConfig();
      const activeBackend = backendFor(config);
      const key = Buffer.from(config.keyBase64, "base64");
      const session: SessionTokens = {
        accessToken: config.accessToken,
        refreshToken: config.refreshToken,
      };
      try {
        await requireEntitlement(activeBackend, session);
        await ensureUserRecord(config, activeBackend, session, key);

        const rows = await activeBackend.fetchLessonsSince(
          config.userId,
          session,
          config.lastPulledAt ?? EPOCH,
        );
        if (rows.length === 0) {
          markSyncSuccess();
          return { pulled: 0, applied: 0, skipped: 0 };
        }

        let applied = 0;
        let skipped = 0;
        let newest = config.lastPulledAt ?? EPOCH;
        const remoteSnapshots = { ...(config.remoteSnapshots ?? {}) };
        for (const row of rows) {
          if (row.updatedAt > newest) newest = row.updatedAt;
          const lesson: unknown = JSON.parse(
            decrypt({ iv: row.iv, ciphertext: row.ciphertext }, key),
          );
          if (!isSyncedLesson(lesson)) {
            skipped += 1;
            continue;
          }
          const local = store.get(lesson.id);
          if (!local || lesson.updatedAt > local.updatedAt) {
            store.upsertFromRemote(lesson);
            applied += 1;
            remoteSnapshots[lesson.id] = lesson.updatedAt;
          }
        }
        writeSyncConfig({ ...config, lastPulledAt: newest, remoteSnapshots });
        markSyncSuccess({ lastPulledAt: newest, remoteSnapshots });
        return { pulled: rows.length, applied, skipped };
      } catch (error) {
        markSyncError(error);
        throw error;
      }
    },

    async run() {
      const { pushed } = await this.push();
      const { pulled, applied } = await this.pull();
      return { pushed, pulled, applied };
    },
  };
}
