import fs from "node:fs";
import type { LessonStore } from "../storage/index.js";
import {
  ensureUserRecord,
  establishKey,
  isAuthError,
  isEntitled,
  requireEntitlement,
} from "./account.js";
import { createSupabaseBackend, type SessionTokens, type SyncBackend } from "./backend.js";
import {
  markSyncError,
  markSyncSuccess,
  readSyncConfig,
  requireSyncConfig,
  type SyncConfig,
  syncConfigPath,
  writeSyncConfig,
} from "./config.js";
import { EPOCH } from "./payload.js";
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
  checkError?: string;
  pendingPushCount: number;
  conflictCount: number;
}

function sessionOf(config: SyncConfig): SessionTokens {
  return { accessToken: config.accessToken, refreshToken: config.refreshToken };
}

export function createSyncEngine(store: LessonStore, backend?: SyncBackend): SyncEngine {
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
      conflictCount: 0,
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
          await withTimeout(pushPendingLessons(store, config, activeBackend, params.session, key));
      } catch (error) {
        console.error(
          `fixmind: initial sync push after login failed (run \`npx fixmind sync push\` manually): ${error instanceof Error ? error.message : String(error)}`,
        );
      }
    }
    return { email: params.email, entitled, session: params.session };
  }

  async function withReadyAccount<T>(
    work: (
      config: SyncConfig,
      activeBackend: SyncBackend,
      session: SessionTokens,
      key: Buffer,
    ) => Promise<T>,
  ): Promise<T> {
    const config = requireSyncConfig();
    const activeBackend = backendFor(config.supabaseUrl, config.supabaseAnonKey);
    const key = Buffer.from(config.keyBase64, "base64");
    const session = sessionOf(config);
    try {
      await requireEntitlement(activeBackend, session);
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
      } catch {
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

    logout() {
      const file = syncConfigPath();
      if (fs.existsSync(file)) fs.rmSync(file);
    },

    async status() {
      const config = readSyncConfig();
      if (!config)
        return { loggedIn: false, syncEnabled: false, pendingPushCount: 0, conflictCount: 0 };
      const activeBackend = backendFor(config.supabaseUrl, config.supabaseAnonKey);
      const session = sessionOf(config);
      try {
        await activeBackend.verifySession(session);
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
        syncEnabled = await isEntitled(activeBackend, session);
      } catch (error) {
        checkError = error instanceof Error ? error.message : String(error);
      }
      return { loggedIn: true, syncEnabled, checkError, ...statusFields(config) };
    },

    async push() {
      return withReadyAccount(async (config, activeBackend, session, key) => {
        const pushed = await pushPendingLessons(store, config, activeBackend, session, key);
        markSyncSuccess();
        return { pushed };
      });
    },

    async pull() {
      return withReadyAccount(async (config, activeBackend, session, key) => {
        const rows = await activeBackend.fetchLessonsSince(
          config.userId,
          session,
          config.lastPulledAt ?? EPOCH,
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
        writeSyncConfig({ ...config, lastPulledAt: newest, remoteSnapshots });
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
