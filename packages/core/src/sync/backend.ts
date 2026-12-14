import dns from "node:dns";
import { createClient } from "@supabase/supabase-js";
import { openInBrowser } from "../browser.js";
import { createOAuthFlow } from "./oauth.js";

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
}

export interface OAuthSession {
  userId: string;
  email: string;
  accessToken: string;
  refreshToken: string;
}

export interface SessionTokens {
  accessToken: string;
  refreshToken: string;
}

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
  upsertLessons(userId: string, session: SessionTokens, rows: SyncRow[]): Promise<void>;
  fetchLessonsSince(
    userId: string,
    session: SessionTokens,
    since: string,
  ): Promise<PulledSyncRow[]>;
}

const EXPIRED_SESSION_CODES: ReadonlySet<string> = new Set([
  "refresh_token_not_found",
  "refresh_token_already_used",
  "session_not_found",
  "session_expired",
  "user_not_found",
  "bad_jwt",
]);

export const SESSION_EXPIRED_MESSAGE =
  "Your sync session has expired. Run `npx fixmind login` again.";

export class SessionExpiredError extends Error {
  constructor(readonly code: string) {
    super(SESSION_EXPIRED_MESSAGE);
    this.name = "SessionExpiredError";
  }
}

class MemoryAuthStorage {
  private store = new Map<string, string>();
  getItem(key: string): string | null {
    return this.store.get(key) ?? null;
  }
  setItem(key: string, value: string): void {
    this.store.set(key, value);
  }
  removeItem(key: string): void {
    this.store.delete(key);
  }
}

export function createSupabaseBackend(url: string, anonKey: string): SyncBackend {
  function client() {
    return createClient(url, anonKey);
  }

  async function startSession(session: SessionTokens) {
    const supabase = client();
    const { data, error } = await supabase.auth.setSession({
      access_token: session.accessToken,
      refresh_token: session.refreshToken,
    });
    if (error?.code && EXPIRED_SESSION_CODES.has(error.code)) {
      throw new SessionExpiredError(error.code);
    }
    if (error) throw new Error(`Sync auth error: ${error.message}`);
    return { supabase, active: data.session };
  }

  async function withSession(session: SessionTokens) {
    return (await startSession(session)).supabase;
  }

  return {
    async signIn(email, password) {
      const supabase = client();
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
      const supabase = client();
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
      return { accessToken: active.access_token, refreshToken: active.refresh_token };
    },

    async getEntitlement(session) {
      const supabase = await withSession(session);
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
      const supabase = await withSession(session);
      const { data, error } = await supabase
        .from("sync_users")
        .select("salt, verifier_ciphertext, verifier_iv")
        .eq("user_id", userId)
        .maybeSingle();
      if (error) throw new Error(`Sync lookup failed: ${error.message}`);
      if (!data) return undefined;
      return {
        salt: data.salt,
        verifierCiphertext: data.verifier_ciphertext,
        verifierIv: data.verifier_iv,
      };
    },

    async createUserRecord(userId, session, record) {
      const supabase = await withSession(session);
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

    async upsertLessons(userId, session, rows) {
      if (rows.length === 0) return;
      const supabase = await withSession(session);
      const { error } = await supabase.from("lessons_sync").upsert(
        rows.map((row) => ({
          user_id: userId,
          lesson_id: row.lessonId,
          ciphertext: row.ciphertext,
          iv: row.iv,
          updated_at: row.updatedAt,
          deleted: row.deleted === true,
        })),
      );
      if (error) throw new Error(`Push failed: ${error.message}`);
    },

    async fetchLessonsSince(userId, session, since) {
      const supabase = await withSession(session);
      const { data, error } = await supabase
        .from("lessons_sync")
        .select("lesson_id, ciphertext, iv, updated_at, deleted, synced_at")
        .eq("user_id", userId)
        .gt("synced_at", since)
        .order("synced_at", { ascending: true });
      if (error) throw new Error(`Pull failed: ${error.message}`);
      return (data ?? []).map((row) => ({
        lessonId: row.lesson_id as string,
        ciphertext: row.ciphertext as string,
        iv: row.iv as string,
        updatedAt: row.updated_at as string,
        deleted: row.deleted === true,
        syncedAt: row.synced_at as string,
      }));
    },
  };
}
