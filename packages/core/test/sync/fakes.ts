import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { encrypt } from "../../src/crypto.js";
import { validateLessonInput } from "../../src/lessons/index.js";
import { createLessonStore, type LessonStore } from "../../src/storage/index.js";
import { readSyncConfig } from "../../src/sync/config.js";
import {
  type AutoPushHandle,
  autoPullOnStart,
  autoPushAfterSave,
  createSyncEngine,
  type Entitlement,
  InvalidCredentialsError,
  type KeyReplacement,
  type PulledSyncRow,
  type SessionTokens,
  type SyncBackend,
  type SyncEngine,
  type SyncRow,
  type SyncUserRecord,
} from "../../src/sync/index.js";

export function lessonInput(overrides: Record<string, unknown> = {}) {
  return validateLessonInput({
    tool: "codex",
    title: "Hydration mismatch",
    originalPrompt: "Fix the theme toggle",
    problem: "Server and client markup differed",
    mistake: "Read localStorage during render",
    rootCause: "Browser APIs are unavailable during SSR",
    fixSummary: "Read localStorage after hydration",
    takeaway: "Keep server and browser output identical until hydration finishes.",
    whenNotApplicable: "Does not apply to values identical on server and client.",
    concepts: ["Next.js hydration"],
    filesChanged: ["app/theme.tsx"],
    reviewQuestions: [{ question: "Why did hydration fail?", expectedAnswer: "Renders differed" }],
    understanding: "unknown",
    tags: [{ name: "nextjs" }],
    ...overrides,
  });
}

export class FakeBackend implements SyncBackend {
  users = new Map<string, { userId: string; password: string }>();
  records = new Map<string, SyncUserRecord>();
  lessons = new Map<string, Map<string, PulledSyncRow>>();
  entitlements = new Map<string, Entitlement>();
  sessionToEmail = new Map<string, string>();
  nextUserId = 1;
  nextSessionId = 1;
  upsertCalls = 0;
  staged = new Map<string, { userId: string; rows: SyncRow[] }>();

  grantEntitlement(
    email: string,
    entitlement: Entitlement = { plan: "pro", status: "active" },
  ): void {
    this.entitlements.set(email, entitlement);
  }

  private issueSession(email: string, userId: string) {
    const accessToken = `access-${this.nextSessionId}`;
    const refreshToken = `refresh-${this.nextSessionId}`;
    this.nextSessionId += 1;
    this.sessionToEmail.set(accessToken, email);
    return { userId, accessToken, refreshToken };
  }

  async signIn(email: string, password: string) {
    const user = this.users.get(email);
    if (!user || user.password !== password) throw new InvalidCredentialsError();
    return this.issueSession(email, user.userId);
  }

  async signUp(email: string, password: string) {
    if (this.users.has(email)) throw new Error("Sign in failed: wrong email or password.");
    const userId = `user-${this.nextUserId++}`;
    this.users.set(email, { userId, password });
    return this.issueSession(email, userId);
  }

  async signInWithGithub(): Promise<never> {
    throw new Error("GitHub OAuth is not exercised in tests; use signIn/signUp.");
  }

  async refreshSession(session: SessionTokens) {
    return session;
  }

  async signOut(_session: SessionTokens) {}

  async getEntitlement(session: SessionTokens) {
    const email = this.sessionToEmail.get(session.accessToken);
    return email ? this.entitlements.get(email) : undefined;
  }

  private hasActiveEntitlement(session: SessionTokens): boolean {
    const email = this.sessionToEmail.get(session.accessToken);
    if (!email) return false;
    const entitlement = this.entitlements.get(email);
    if (entitlement?.status !== "active") return false;
    if (!entitlement.currentPeriodEnd) return true;
    return Date.parse(entitlement.currentPeriodEnd) > Date.now();
  }

  async getUserRecord(userId: string, session: SessionTokens) {
    if (!this.hasActiveEntitlement(session)) return undefined;
    return this.records.get(userId);
  }

  async createUserRecord(userId: string, session: SessionTokens, record: SyncUserRecord) {
    if (!this.hasActiveEntitlement(session)) {
      throw new Error(
        'Sync setup failed: new row violates row-level security policy for table "sync_users"',
      );
    }
    this.records.set(userId, { keyId: randomUUID(), ...record });
  }

  async upsertLessons(userId: string, _session: SessionTokens, rows: SyncRow[]) {
    this.upsertCalls += 1;
    const existing = this.lessons.get(userId) ?? new Map<string, PulledSyncRow>();
    const syncedAt = new Date().toISOString();
    for (const row of rows) existing.set(row.lessonId, { ...row, syncedAt });
    this.lessons.set(userId, existing);
  }

  async stageLessons(userId: string, _session: SessionTokens, rows: SyncRow[], keyId: string) {
    this.staged.set(keyId, { userId, rows });
  }

  async discardStagedLessons(_session: SessionTokens) {
    this.staged.clear();
  }

  async latestSyncedAt(userId: string, _session: SessionTokens) {
    const syncedTimes = [...(this.lessons.get(userId)?.values() ?? [])].map((row) => row.syncedAt);
    return syncedTimes.sort().at(-1) ?? "1970-01-01T00:00:00.000Z";
  }

  async replaceUserRecord(session: SessionTokens, replacement: KeyReplacement) {
    const staged = this.staged.get(replacement.record.keyId);
    assert.ok(staged);
    assert.equal(staged.rows.length, replacement.lessonCount);
    assert.equal(this.records.get(staged.userId)?.keyId, replacement.currentKeyId);
    if ((await this.latestSyncedAt(staged.userId, session)) > replacement.seenSyncedAt)
      throw new Error("sync_changed_elsewhere");
    const syncedAt = new Date().toISOString();
    this.records.set(staged.userId, replacement.record);
    this.lessons.set(
      staged.userId,
      new Map(staged.rows.map((row) => [row.lessonId, { ...row, syncedAt }])),
    );
    this.staged.clear();
  }

  async signOutOtherDevices(_session: SessionTokens) {}

  async fetchLessonsSince(userId: string, _session: SessionTokens, since: string) {
    const existing = this.lessons.get(userId) ?? new Map<string, PulledSyncRow>();
    return [...existing.values()].filter((row) => Date.parse(row.syncedAt) > Date.parse(since));
  }
}

// scheduleAutoPush unrefs its debounce timer, relying on the long-running MCP or dashboard
// server to keep the process alive; Node 22 ends an otherwise idle test before it fires.
export async function awaitFlushed(...handles: AutoPushHandle[]): Promise<void> {
  const keepAlive = setInterval(() => {}, 1_000);
  try {
    for (const handle of handles) await handle.flushed;
  } finally {
    clearInterval(keepAlive);
  }
}

export function withMachine<T>(run: (store: LessonStore) => Promise<T>): () => Promise<T> {
  return async () => {
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), "fixmind-sync-"));
    const previousDataDir = process.env.FIXMIND_DATA_DIR;
    process.env.FIXMIND_DATA_DIR = directory;
    const store = createLessonStore(path.join(directory, "test.db"));
    try {
      return await run(store);
    } finally {
      store.close();
      fs.rmSync(directory, { recursive: true, force: true });
      if (previousDataDir === undefined) delete process.env.FIXMIND_DATA_DIR;
      else process.env.FIXMIND_DATA_DIR = previousDataDir;
    }
  };
}

export function machine(): {
  directory: string;
  store: LessonStore;
  use: () => void;
  cleanup: () => void;
} {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), "fixmind-sync-"));
  const store = createLessonStore(path.join(directory, "test.db"));
  const previousDataDir = process.env.FIXMIND_DATA_DIR;
  return {
    directory,
    store,
    use: () => {
      process.env.FIXMIND_DATA_DIR = directory;
    },
    cleanup: () => {
      store.close();
      fs.rmSync(directory, { recursive: true, force: true });
      if (previousDataDir === undefined) delete process.env.FIXMIND_DATA_DIR;
      else process.env.FIXMIND_DATA_DIR = previousDataDir;
    },
  };
}

export class FlakyBackend extends FakeBackend {
  failuresRemaining = 0;

  async upsertLessons(userId: string, session: SessionTokens, rows: SyncRow[]) {
    if (this.failuresRemaining > 0) {
      this.failuresRemaining -= 1;
      throw new Error("network unavailable");
    }
    await super.upsertLessons(userId, session, rows);
  }
}

export async function captureWarnings(run: () => Promise<void>): Promise<string[]> {
  const originalError = console.error;
  const warnings: string[] = [];
  console.error = (message: string) => warnings.push(message);
  try {
    await run();
  } finally {
    console.error = originalError;
  }
  return warnings;
}

export function entitledMachine(
  breakBackend: (backend: FakeBackend) => void,
  check: (result: { warnings: string[]; backend: FakeBackend }) => void,
): () => Promise<void> {
  return withMachine(async (store) => {
    const backend = new FakeBackend();
    backend.grantEntitlement("dev@example.com");
    await createSyncEngine(store, backend).login({
      supabaseUrl: "https://example.supabase.co",
      supabaseAnonKey: "anon-key",
      email: "dev@example.com",
      password: "hunter2",
      passphrase: "shared passphrase",
    });
    store.save(lessonInput());
    breakBackend(backend);
    const warnings = await captureWarnings(async () => {
      await autoPushAfterSave(store, backend);
      await autoPullOnStart(store, backend);
    });
    check({ warnings, backend });
  });
}

export const later = () => new Promise((resolve) => setTimeout(resolve, 5));

export async function withTwoDevices(
  run: (devices: {
    backend: FakeBackend;
    a: { store: LessonStore; engine: SyncEngine; use: () => void };
    b: { store: LessonStore; engine: SyncEngine; use: () => void };
    lessonId: string;
  }) => Promise<void>,
  backend: FakeBackend = new FakeBackend(),
): Promise<void> {
  backend.grantEntitlement("dev@example.com");
  const credentials = {
    supabaseUrl: "https://example.supabase.co",
    supabaseAnonKey: "anon-key",
    email: "dev@example.com",
    password: "hunter2",
    passphrase: "shared passphrase",
  };
  const a = machine();
  const b = machine();
  try {
    a.use();
    const engineA = createSyncEngine(a.store, backend);
    await engineA.login(credentials);
    const lessonId = a.store.save(lessonInput()).id;
    await engineA.push();
    b.use();
    const engineB = createSyncEngine(b.store, backend);
    await engineB.login(credentials);
    await engineB.pull();
    assert.ok(b.store.get(lessonId));
    await run({
      backend,
      a: { store: a.store, engine: engineA, use: a.use },
      b: { store: b.store, engine: engineB, use: b.use },
      lessonId,
    });
  } finally {
    a.cleanup();
    b.cleanup();
  }
}

export function postgresTimestamp(iso: string, offsetHours = 0): string {
  const wallClock = new Date(Date.parse(iso) + offsetHours * 3_600_000).toISOString();
  const offset = `${offsetHours < 0 ? "-" : "+"}${String(Math.abs(offsetHours)).padStart(2, "0")}:00`;
  return `${wallClock.slice(0, 23).replace(/\.?0+$/, "")}${offset}`;
}

export function injectRemoteDeletion(
  backend: FakeBackend,
  lessonId: string,
  updatedAt: string,
): void {
  const rows = [...backend.lessons.values()][0];
  assert.ok(rows);
  const key = Buffer.from(readSyncConfig()?.keyBase64 ?? "", "base64");
  const marker = encrypt(
    JSON.stringify({ id: lessonId, deleted: true, deletedAt: updatedAt }),
    key,
  );
  rows.set(lessonId, { lessonId, ...marker, updatedAt, deleted: true, syncedAt: updatedAt });
}
