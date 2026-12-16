import dns from "node:dns";
import { createClient } from "@supabase/supabase-js";
import { openInBrowser } from "../browser.js";
import {
  fetchVersionsSince,
  type RemoteVersion,
  toPulledRow,
  toRemoteRow,
  uploadBatches,
} from "./lesson-rows.js";
import { createOAuthFlow, MemoryAuthStorage } from "./oauth.js";
import { EPOCH } from "./reconcile.js";
import { SessionExpiredError, type SessionTokens, throwAuthError, toTokens } from "./session.js";

// Some networks resolve AAAA records that time out instead of failing fast,
// which undici's fetch surfaces as an opaque "TypeError: fetch failed".
// Resolving IPv4 first avoids that hang on Supabase's auth/token calls.
dns.setDefaultResultOrder("ipv4first");

const OAUTH_CALLBACK_PORT = 51763;
export const PRICING_URL = process.env.FIXMIND_PRICING_URL ?? "https://fixmind.dev/pricing";

export const WRONG_PASSWORD_MESSAGE = "Sign in failed: wrong email or password.";

export class InvalidCredentialsError extends Error {
  constructor() {
    super(WRONG_PASSWORD_MESSAGE);
    this.name = "InvalidCredentialsError";
  }
}

const DOWNLOAD_BATCH_ROWS = 20;
const MIN_TOKEN_LIFETIME_MS = 10 * 60 * 1000;

export interface SyncRow {
  lessonId: string;
  ciphertext: string;
  iv: string;
  updatedAt: string;
  deleted?: boolean;
}

export interface PulledSyncRow extends SyncRow {
  syncedAt: string;
}

export interface Entitlement {
  plan: string;
  status: string;
  currentPeriodEnd?: string | null;
}

export interface SyncUserRecord {
  salt: string;
  verifierCiphertext: string;
  verifierIv: string;
  keyId?: string;
}

export interface KeyReplacement {
  currentKeyId: string;
  record: SyncUserRecord & { keyId: string };
  lessonCount: number;
  seenSyncedAt: string;
}

export interface OAuthSession {
  userId: string;
  email: string;
  accessToken: string;
  refreshToken: string;
}

// Rows this device already has come back without their content, to avoid downloading it again.
export type HasVersion = (lessonId: string, updatedAt: string) => boolean;

export interface SyncBackend {
  signIn(
    email: string,
    password: string,
  ): Promise<{ userId: string; refreshToken: string; accessToken: string }>;
  signUp(
    email: string,
    password: string,
  ): Promise<{ userId: string; refreshToken: string; accessToken: string }>;
  signInWithGithub(onAuthUrl?: (url: string) => void): Promise<OAuthSession>;
  refreshSession(session: SessionTokens): Promise<SessionTokens>;
  signOut(session: SessionTokens): Promise<void>;
  getEntitlement(session: SessionTokens): Promise<Entitlement | undefined>;
  getUserRecord(userId: string, session: SessionTokens): Promise<SyncUserRecord | undefined>;
  createUserRecord(userId: string, session: SessionTokens, record: SyncUserRecord): Promise<void>;
  upsertLessons(
    userId: string,
    session: SessionTokens,
    rows: SyncRow[],
    keyId?: string,
  ): Promise<void>;
  stageLessons(
    userId: string,
    session: SessionTokens,
    rows: SyncRow[],
    keyId: string,
  ): Promise<void>;
  discardStagedLessons(session: SessionTokens): Promise<void>;
  latestSyncedAt(userId: string, session: SessionTokens): Promise<string>;
  replaceUserRecord(session: SessionTokens, replacement: KeyReplacement): Promise<void>;
  signOutOtherDevices(session: SessionTokens): Promise<void>;
  fetchLessonsSince(
    userId: string,
    session: SessionTokens,
    since: string,
    hasVersion?: HasVersion,
  ): Promise<PulledSyncRow[]>;
}

const REPLACE_KEY_ERRORS: Record<string, string> = {
  sync_changed_elsewhere:
    "Another device synced during the update, so nothing was changed. Run the command again.",
  sync_upload_incomplete:
    "Some lessons did not finish uploading, so nothing was changed. Run the command again.",
  sync_sign_in_too_old: "This sign-in is too old. Run the command again to sign in again.",
};

export function createSupabaseBackend(url: string, anonKey: string): SyncBackend {
  function authClient() {
    return createClient(url, anonKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });
  }

  async function startSession(session: SessionTokens) {
    const supabase = authClient();
    const { data, error } = await supabase.auth.setSession({
      access_token: session.accessToken,
      refresh_token: session.refreshToken,
    });
    throwAuthError(error);
    return { supabase, active: data.session };
  }

  // A fixed token, because a refresh here would invalidate the saved one without replacing it.
  function dataClient({ accessToken }: SessionTokens) {
    return createClient(url, anonKey, { accessToken: async () => accessToken });
  }

  return {
    async signIn(email, password) {
      const supabase = authClient();
      const { data, error } = await supabase.auth.signInWithPassword({ email, password });
      if (error?.code === "invalid_credentials") throw new InvalidCredentialsError();
      if (error || !data.session)
        throw new Error(`Sign in failed: ${error?.message ?? "no session"}`);
      return {
        userId: data.user.id,
        accessToken: data.session.access_token,
        refreshToken: data.session.refresh_token,
      };
    },

    async signUp(email, password) {
      const supabase = authClient();
      const { data, error } = await supabase.auth.signUp({ email, password });
      // With email confirmation on, Supabase hides existing accounts behind a user with no identities.
      if (error?.code === "user_already_exists" || data.user?.identities?.length === 0)
        throw new Error(WRONG_PASSWORD_MESSAGE);
      if (error) throw new Error(`Sign up failed: ${error.message}`);
      if (!data.session || !data.user) {
        throw new Error(
          "Account created. Check your email to confirm it, then run `npx fixmind login` again.",
        );
      }
      return {
        userId: data.user.id,
        accessToken: data.session.access_token,
        refreshToken: data.session.refresh_token,
      };
    },

    async signInWithGithub(onAuthUrl) {
      const supabase = createClient(url, anonKey, {
        auth: {
          flowType: "pkce",
          storage: new MemoryAuthStorage(),
          persistSession: false,
          autoRefreshToken: false,
          detectSessionInUrl: false,
        },
      });

      const redirectTo = `http://127.0.0.1:${OAUTH_CALLBACK_PORT}`;
      const { data, error } = await supabase.auth.signInWithOAuth({
        provider: "github",
        options: { redirectTo, skipBrowserRedirect: true },
      });
      if (error || !data.url)
        throw new Error(`GitHub sign in failed: ${error?.message ?? "no auth URL"}`);

      const flow = createOAuthFlow(OAUTH_CALLBACK_PORT, data.url);
      try {
        onAuthUrl?.(data.url);
        openInBrowser(data.url);
      } catch (error) {
        flow.cancel();
        throw error;
      }

      const code = await flow.codePromise;
      const { data: exchanged, error: exchangeError } =
        await supabase.auth.exchangeCodeForSession(code);
      if (exchangeError || !exchanged.session) {
        throw new Error(`GitHub sign in failed: ${exchangeError?.message ?? "no session"}`);
      }
      return {
        userId: exchanged.user.id,
        email: exchanged.user.email ?? "",
        accessToken: exchanged.session.access_token,
        refreshToken: exchanged.session.refresh_token,
      };
    },

    async signOut(session) {
      const { supabase } = await startSession(session);
      const { error } = await supabase.auth.signOut();
      if (error) throw new Error(`Sign out failed: ${error.message}`);
    },

    async refreshSession(session) {
      const { active } = await startSession(session);
      if (!active) throw new SessionExpiredError("no_session");
      const expiresAt = (active.expires_at ?? 0) * 1000;
      if (expiresAt - Date.now() > MIN_TOKEN_LIFETIME_MS) return toTokens(active);

      const { data, error } = await authClient().auth.refreshSession({
        refresh_token: active.refresh_token,
      });
      throwAuthError(error);
      if (!data.session) throw new SessionExpiredError("no_session");
      return toTokens(data.session);
    },

    async getEntitlement(session) {
      const supabase = dataClient(session);
      const { data, error } = await supabase
        .from("entitlements")
        .select("plan, status, current_period_end")
        .maybeSingle();
      if (error) throw new Error(`Entitlement check failed: ${error.message}`);
      if (!data) return undefined;
      return {
        plan: data.plan,
        status: data.status,
        currentPeriodEnd: data.current_period_end,
      };
    },

    async getUserRecord(userId, session) {
      const supabase = dataClient(session);
      const { data, error } = await supabase
        .from("sync_users")
        .select("salt, verifier_ciphertext, verifier_iv, key_id")
        .eq("user_id", userId)
        .maybeSingle();
      if (error) throw new Error(`Sync lookup failed: ${error.message}`);
      if (!data) return undefined;
      return {
        salt: data.salt,
        verifierCiphertext: data.verifier_ciphertext,
        verifierIv: data.verifier_iv,
        keyId: data.key_id,
      };
    },

    async createUserRecord(userId, session, record) {
      const supabase = dataClient(session);
      const { error } = await supabase.from("sync_users").insert({
        user_id: userId,
        salt: record.salt,
        verifier_ciphertext: record.verifierCiphertext,
        verifier_iv: record.verifierIv,
      });
      if (error?.code === "42501") {
        throw new Error(
          `Sync setup failed: the server requires an active Pro or Team plan for this account. Subscribe at ${PRICING_URL}, then run \`npx fixmind login\` again.`,
        );
      }
      if (error) throw new Error(`Sync setup failed: ${error.message}`);
    },

    async upsertLessons(userId, session, rows, keyId) {
      if (rows.length === 0) return;
      const supabase = dataClient(session);
      for (const batch of uploadBatches(rows)) {
        const { error } = await supabase
          .from("lessons_sync")
          .upsert(batch.map((row) => toRemoteRow(userId, row, keyId)));
        if (error) throw new Error(`Push failed: ${error.message}`);
      }
    },

    async stageLessons(userId, session, rows, keyId) {
      const supabase = dataClient(session);
      for (const batch of uploadBatches(rows)) {
        // Staged rows are hidden from reads, which an upsert would need.
        const { error } = await supabase
          .from("lessons_sync")
          .insert(batch.map((row) => toRemoteRow(userId, row, keyId)));
        if (error) throw new Error(`Upload failed: ${error.message}`);
      }
    },

    async discardStagedLessons(session) {
      const supabase = dataClient(session);
      const { error } = await supabase.rpc("discard_unused_sync_rows");
      if (error) throw new Error(`Sync cleanup failed: ${error.message}`);
    },

    async latestSyncedAt(userId, session) {
      const supabase = dataClient(session);
      const { data, error } = await supabase
        .from("lessons_sync")
        .select("synced_at")
        .eq("user_id", userId)
        .order("synced_at", { ascending: false })
        .limit(1)
        .maybeSingle();
      if (error) throw new Error(`Sync lookup failed: ${error.message}`);
      return data?.synced_at ?? EPOCH;
    },

    async replaceUserRecord(session, { currentKeyId, record, lessonCount, seenSyncedAt }) {
      const supabase = dataClient(session);
      const { error } = await supabase.rpc("replace_sync_key", {
        p_current_key_id: currentKeyId,
        p_key_id: record.keyId,
        p_salt: record.salt,
        p_verifier_ciphertext: record.verifierCiphertext,
        p_verifier_iv: record.verifierIv,
        p_row_count: lessonCount,
        p_seen_synced_at: seenSyncedAt,
      });
      if (error) {
        throw new Error(
          REPLACE_KEY_ERRORS[error.message] ?? `Passphrase update failed: ${error.message}`,
        );
      }
    },

    async signOutOtherDevices(session) {
      const { supabase } = await startSession(session);
      const { error } = await supabase.auth.signOut({ scope: "others" });
      if (error) throw new Error(`Sign out failed: ${error.message}`);
    },

    async fetchLessonsSince(userId, session, since, hasVersion = () => false) {
      const supabase = dataClient(session);
      const versions = await fetchVersionsSince(supabase, userId, since);
      const isKnown = (row: RemoteVersion) =>
        !row.deleted && hasVersion(row.lesson_id, row.updated_at);
      const rows: PulledSyncRow[] = versions
        .filter(isKnown)
        .map((row) => toPulledRow({ ...row, ciphertext: "", iv: "" }, row.synced_at));

      const changed = versions.filter((row) => !isKnown(row));
      const syncedAt = new Map(changed.map((row) => [row.lesson_id, row.synced_at]));
      for (let start = 0; start < changed.length; start += DOWNLOAD_BATCH_ROWS) {
        const { data, error } = await supabase
          .from("lessons_sync")
          .select("lesson_id, ciphertext, iv, updated_at, deleted")
          .eq("user_id", userId)
          .in(
            "lesson_id",
            changed.slice(start, start + DOWNLOAD_BATCH_ROWS).map((row) => row.lesson_id),
          );
        if (error) throw new Error(`Pull failed: ${error.message}`);
        for (const row of data) rows.push(toPulledRow(row, syncedAt.get(row.lesson_id) ?? since));
      }
      return rows;
    },
  };
}
