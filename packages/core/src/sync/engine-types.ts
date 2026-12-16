import type { SyncHealth } from "./health.js";
import type { SessionTokens } from "./session.js";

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

export interface LoginAccount {
  supabaseUrl: string;
  supabaseAnonKey: string;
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
  resumeGithubLogin(params: LoginAccount): Promise<LoginResult | undefined>;
  signInWithPassword(params: {
    supabaseUrl: string;
    supabaseAnonKey: string;
    email: string;
    password: string;
  }): Promise<GithubLoginResult>;
  changePassphrase(params: LoginAccount & { passphrase: string }): Promise<KeyChangeResult>;
  resetSync(params: LoginAccount & { passphrase: string }): Promise<KeyChangeResult>;
  logout(): Promise<{ revoked: boolean }>;
  status(): Promise<SyncStatus>;
  push(): Promise<{ pushed: number }>;
  pull(): Promise<{ pulled: number; applied: number; skipped: number }>;
  run(): Promise<{ pushed: number; pulled: number; applied: number }>;
}

export interface KeyChangeResult {
  uploaded: number;
  unreadable: number;
  otherDevicesSignedOut: boolean;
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
