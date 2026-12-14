import type { SyncedLessonStore } from "../storage/index.js";
import {
  ensureUserRecord,
  establishKey,
  isAuthError,
  isEntitled,
  requireEntitlement,
} from "./account.js";
import {
  createSupabaseBackend,
  InvalidCredentialsError,
  type SessionTokens,
  type SyncBackend,
} from "./backend.js";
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
import { type SyncHealth, syncHealth } from "./health.js";
import { pullStart } from "./reconcile.js";
import { applyPulledRows, pendingPushCount, pushPendingLessons, withTimeout } from "./transfer.js";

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
  logout(): Promise<{ revoked: boolean }>;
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
  checkError?: string;
  pendingPushCount: number;
  health: SyncHealth;
}

type SyncStatusFacts = Omit<SyncStatus, "health">;

const QUEUE_WAIT_LIMIT_MS = 30_000;
let syncQueue: Promise<unknown> = Promise.resolve();

// Refreshing rotates the refresh token, so two overlapping operations in one process would
// each spend it and the second would be logged out; they also write sync.json.
function oneAtATime<T>(work: () => Promise<T>): Promise<T> {
  const previous = syncQueue;
  const waitLimit = new Promise<void>((resolve) =>
    setTimeout(resolve, QUEUE_WAIT_LIMIT_MS).unref(),
  );
  const next = Promise.race([previous.catch(() => undefined), waitLimit]).then(work);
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

  async function completeLogin(params: {
    supabaseUrl: string;
    supabaseAnonKey: string;
    email: string;
    userId: string;
    session: SessionTokens;
    passphrase: string;
  }): Promise<LoginResult> {
    const activeBackend = backendFor(params.supabaseUrl, params.supabaseAnonKey);
    const entitled = await isEntitled(activeBackend, params.session);
    const { key, salt } = await establishKey({
      activeBackend,
      userId: params.userId,
      sessionTokens: params.session,
      passphrase: params.passphrase,
      entitled,
      previousConfig: readSyncConfig(),
    });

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
        if (config) {
          const { progress } = await withTimeout(
            oneAtATime(() => pushPendingLessons(store, config, activeBackend, params.session, key)),
          );
          patchSyncConfig(progress);
        }
      } catch (error) {
        console.error(
          `fixmind: initial sync push after login failed (run \`npx fixmind sync push\` manually): ${error instanceof Error ? error.message : String(error)}`,
        );
      }
    }
    return { email: params.email, entitled, session: params.session };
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
      await ensureUserRecord(config, activeBackend, session, key);
      return await work(config, activeBackend, session, key);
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
      return withReadyAccount(async (config, activeBackend, session, key) => {
        const { pushed, progress } = await pushPendingLessons(
          store,
          config,
          activeBackend,
          session,
          key,
        );
        markSyncSuccess(progress);
        return { pushed };
      });
    },

    async pull() {
      return withReadyAccount(async (config, activeBackend, session, key) => {
        const rows = await activeBackend.fetchLessonsSince(
          config.userId,
          session,
          pullStart(config.lastPulledAt),
        );
        if (rows.length === 0) {
          markSyncSuccess();
          return { pulled: 0, applied: 0, skipped: 0 };
        }
        const { applied, skipped, newest, remoteSnapshots } = applyPulledRows(
          store,
          config,
          rows,
          key,
        );
        markSyncSuccess({ lastPulledAt: newest, remoteSnapshots });
        return { pulled: rows.length, applied, skipped };
      });
    },

    async run() {
      const { pushed } = await this.push();
      const { pulled, applied } = await this.pull();
      return { pushed, pulled, applied };
    },
  };
}
