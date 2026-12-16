import type { SyncedLessonStore } from "../storage/index.js";
import {
  type AccountKey,
  ensureUserRecord,
  establishKey,
  findSavedKey,
  isAuthError,
  isEntitled,
  requireEntitlement,
} from "./account.js";
import { createSupabaseBackend, InvalidCredentialsError, type SyncBackend } from "./backend.js";
import {
  clearSyncConfig,
  markSyncError,
  markSyncSuccess,
  patchSyncConfig,
  readSyncConfig,
  requireSyncConfig,
  type SyncConfig,
  writeSyncConfig,
} from "./config.js";
import type {
  KeyChangeResult,
  LoginAccount,
  LoginResult,
  SyncEngine,
  SyncStatus,
} from "./engine-types.js";
import { syncHealth } from "./health.js";
import { EPOCH, isSameVersion, pullStart } from "./reconcile.js";
import { changeKey, resetKey } from "./replace-key.js";
import type { SessionTokens } from "./session.js";
import { applyPulledRows, pendingPushCount, pushPendingLessons } from "./transfer.js";

type SyncStatusFacts = Omit<SyncStatus, "health">;

let syncQueue: Promise<unknown> = Promise.resolve();

// Refreshing rotates the refresh token, so two overlapping operations in one process would
// each spend it and the second would be logged out; they also write sync.json.
function oneAtATime<T>(work: () => Promise<T>): Promise<T> {
  const next = syncQueue.catch(() => undefined).then(work);
  syncQueue = next.catch(() => undefined);
  return next;
}

function sessionOf(config: SyncConfig): SessionTokens {
  return { accessToken: config.accessToken, refreshToken: config.refreshToken };
}

function rememberEntitlement(config: SyncConfig, entitled: boolean): void {
  if (config.entitled !== entitled) patchSyncConfig({ entitled });
}

async function withRefreshedSession(
  config: SyncConfig,
  activeBackend: SyncBackend,
): Promise<SyncConfig> {
  const session = await activeBackend.refreshSession(sessionOf(config));
  if (session.accessToken === config.accessToken && session.refreshToken === config.refreshToken)
    return config;
  patchSyncConfig(session);
  return { ...config, ...session };
}

export function createSyncEngine(store: SyncedLessonStore, backend?: SyncBackend): SyncEngine {
  function backendFor(supabaseUrl: string, supabaseAnonKey: string): SyncBackend {
    return backend ?? createSupabaseBackend(supabaseUrl, supabaseAnonKey);
  }

  function statusFields(config: SyncConfig) {
    return {
      email: config.email,
      lastPushedAt: config.lastPushedAt,
      lastPulledAt: config.lastPulledAt,
      lastSuccessfulSyncAt: config.lastSuccessfulSyncAt,
      lastSyncError: config.lastSyncError,
      pendingPushCount: pendingPushCount(store, config),
    };
  }

  async function pullChanges(
    config: SyncConfig,
    activeBackend: SyncBackend,
    session: SessionTokens,
    key: Buffer,
  ): Promise<{ pulled: number; applied: number; skipped: number }> {
    const hasVersion = (lessonId: string, updatedAt: string) =>
      isSameVersion(store.get(lessonId)?.updatedAt, updatedAt);
    const rows = await activeBackend.fetchLessonsSince(
      config.userId,
      session,
      pullStart(config.lastPulledAt),
      hasVersion,
    );
    if (rows.length === 0) {
      markSyncSuccess();
      return { pulled: 0, applied: 0, skipped: 0 };
    }
    const pulled = rows.filter((row) => !hasVersion(row.lessonId, row.updatedAt)).length;
    const { applied, skipped, newest, remoteSnapshots } = applyPulledRows(store, config, rows, key);
    markSyncSuccess({ lastPulledAt: newest, remoteSnapshots });
    return { pulled, applied, skipped };
  }

  // Uploads replace the server's copy, so newer remote versions must be pulled first.
  async function pullThenPush(
    config: SyncConfig,
    activeBackend: SyncBackend,
    session: SessionTokens,
    key: Buffer,
  ): Promise<{ pushed: number; pulled: number; applied: number }> {
    const { pulled, applied } = await pullChanges(config, activeBackend, session, key);
    const { pushed, progress } = await pushPendingLessons(
      store,
      requireSyncConfig(),
      activeBackend,
      session,
      key,
    );
    markSyncSuccess(progress);
    return { pushed, pulled, applied };
  }

  async function completeLogin(
    params: LoginAccount & { passphrase: string },
  ): Promise<LoginResult> {
    const activeBackend = backendFor(params.supabaseUrl, params.supabaseAnonKey);
    const entitled = await isEntitled(activeBackend, params.session);
    const accountKey = await establishKey({
      activeBackend,
      userId: params.userId,
      sessionTokens: params.session,
      passphrase: params.passphrase,
      entitled,
      previousConfig: readSyncConfig(),
    });
    return finishLogin(params, entitled, accountKey);
  }

  async function resumeLogin(params: LoginAccount): Promise<LoginResult | undefined> {
    const activeBackend = backendFor(params.supabaseUrl, params.supabaseAnonKey);
    const entitled = await isEntitled(activeBackend, params.session);
    const savedConfig = readSyncConfig();
    const saved = await findSavedKey({
      activeBackend,
      userId: params.userId,
      sessionTokens: params.session,
      entitled,
      savedConfig,
    });
    return saved && finishLogin(params, entitled, saved, savedConfig);
  }

  async function finishLogin(
    params: LoginAccount,
    entitled: boolean,
    { key, salt, keyId }: AccountKey,
    syncProgress?: SyncConfig,
  ): Promise<LoginResult> {
    const activeBackend = backendFor(params.supabaseUrl, params.supabaseAnonKey);
    writeSyncConfig({
      ...syncProgress,
      supabaseUrl: params.supabaseUrl,
      supabaseAnonKey: params.supabaseAnonKey,
      email: params.email,
      userId: params.userId,
      accessToken: params.session.accessToken,
      refreshToken: params.session.refreshToken,
      salt,
      keyBase64: key.toString("base64"),
      keyId,
      entitled,
      lastSyncError: undefined,
    });
    if (entitled) {
      try {
        await oneAtATime(() =>
          pullThenPush(requireSyncConfig(), activeBackend, params.session, key),
        );
      } catch (error) {
        console.error(
          `fixmind: initial sync push after login failed (run \`npx fixmind sync push\` manually): ${error instanceof Error ? error.message : String(error)}`,
        );
      }
    }
    return { email: params.email, entitled, session: params.session };
  }

  async function replaceKey(
    params: LoginAccount & { passphrase: string },
    mode: "change" | "reset",
  ): Promise<KeyChangeResult> {
    const activeBackend = backendFor(params.supabaseUrl, params.supabaseAnonKey);
    requireEntitlement(await isEntitled(activeBackend, params.session));
    const savedConfig = readSyncConfig();
    const request = { ...params, activeBackend };
    const { accountKey, ...result } = await oneAtATime(() =>
      mode === "change"
        ? changeKey(request, savedConfig)
        : resetKey(request, store.updatedSince(EPOCH)),
    );
    await finishLogin(params, true, accountKey, mode === "change" ? savedConfig : undefined);
    return result;
  }

  async function statusFacts(): Promise<SyncStatusFacts> {
    let config = readSyncConfig();
    if (!config) return { loggedIn: false, syncEnabled: false, pendingPushCount: 0 };
    const activeBackend = backendFor(config.supabaseUrl, config.supabaseAnonKey);
    try {
      config = await withRefreshedSession(config, activeBackend);
    } catch (error) {
      if (isAuthError(error)) {
        return {
          loggedIn: false,
          syncEnabled: false,
          needsReauth: true,
          ...statusFields(config),
        };
      }
      return {
        loggedIn: true,
        syncEnabled: false,
        checkError: error instanceof Error ? error.message : String(error),
        ...statusFields(config),
      };
    }
    let syncEnabled = false;
    let checkError: string | undefined;
    try {
      syncEnabled = await isEntitled(activeBackend, sessionOf(config));
      rememberEntitlement(config, syncEnabled);
    } catch (error) {
      checkError = error instanceof Error ? error.message : String(error);
    }
    return { loggedIn: true, syncEnabled, checkError, ...statusFields(config) };
  }

  async function withReadyAccount<T>(
    work: (
      config: SyncConfig,
      activeBackend: SyncBackend,
      session: SessionTokens,
      key: Buffer,
    ) => Promise<T>,
  ): Promise<T> {
    return oneAtATime(() => readyAccountWork(work));
  }

  async function readyAccountWork<T>(
    work: (
      config: SyncConfig,
      activeBackend: SyncBackend,
      session: SessionTokens,
      key: Buffer,
    ) => Promise<T>,
  ): Promise<T> {
    const storedConfig = requireSyncConfig();
    const activeBackend = backendFor(storedConfig.supabaseUrl, storedConfig.supabaseAnonKey);
    const key = Buffer.from(storedConfig.keyBase64, "base64");
    try {
      const config = await withRefreshedSession(storedConfig, activeBackend);
      const session = sessionOf(config);
      const entitled = await isEntitled(activeBackend, session);
      rememberEntitlement(config, entitled);
      requireEntitlement(entitled);
      const keyId = await ensureUserRecord(config, activeBackend, session, key);
      if (config.keyId !== keyId) patchSyncConfig({ keyId });
      return await work({ ...config, keyId }, activeBackend, session, key);
    } catch (error) {
      markSyncError(error);
      throw error;
    }
  }

  return {
    async login({ supabaseUrl, supabaseAnonKey, email, password, passphrase }) {
      const activeBackend = backendFor(supabaseUrl, supabaseAnonKey);

      let session: { userId: string; accessToken: string; refreshToken: string };
      try {
        session = await activeBackend.signIn(email, password);
      } catch (error) {
        if (!(error instanceof InvalidCredentialsError)) throw error;
        session = await activeBackend.signUp(email, password);
      }
      return await completeLogin({
        supabaseUrl,
        supabaseAnonKey,
        email,
        userId: session.userId,
        session: { accessToken: session.accessToken, refreshToken: session.refreshToken },
        passphrase,
      });
    },

    async loginWithGithub({ supabaseUrl, supabaseAnonKey, onAuthUrl }) {
      const session = await backendFor(supabaseUrl, supabaseAnonKey).signInWithGithub(onAuthUrl);
      return {
        email: session.email,
        userId: session.userId,
        session: { accessToken: session.accessToken, refreshToken: session.refreshToken },
      };
    },

    async completeGithubLogin(params) {
      return completeLogin(params);
    },

    async resumeGithubLogin(params) {
      return resumeLogin(params);
    },

    async signInWithPassword({ supabaseUrl, supabaseAnonKey, email, password }) {
      const { userId, ...session } = await backendFor(supabaseUrl, supabaseAnonKey).signIn(
        email,
        password,
      );
      return { email, userId, session };
    },

    async changePassphrase(params) {
      return replaceKey(params, "change");
    },

    async resetSync(params) {
      return replaceKey(params, "reset");
    },

    async logout() {
      const config = readSyncConfig();
      let revoked = false;
      if (config) {
        try {
          await backendFor(config.supabaseUrl, config.supabaseAnonKey).signOut(sessionOf(config));
          revoked = true;
        } catch {}
      }
      clearSyncConfig();
      return { revoked };
    },

    async status() {
      const facts = await oneAtATime(statusFacts);
      return { ...facts, health: syncHealth(facts) };
    },

    async push() {
      const { pushed } = await withReadyAccount(pullThenPush);
      return { pushed };
    },

    async pull() {
      return withReadyAccount(pullChanges);
    },

    async run() {
      const { pushed, pulled, applied } = await withReadyAccount(pullThenPush);
      return { pushed, pulled, applied };
    },
  };
}
