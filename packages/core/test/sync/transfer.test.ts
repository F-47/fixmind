import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { createLessonStore } from "../../src/storage/index.js";
import { createSyncEngine, isSyncedLesson } from "../../src/sync/index.js";
import { FakeBackend, lessonInput, machine, withMachine } from "./fakes.js";

test("status reports pending local changes before the first push", async () => {
  const backend = new FakeBackend();
  backend.grantEntitlement("dev@example.com");
  const credentials = {
    supabaseUrl: "https://example.supabase.co",
    supabaseAnonKey: "anon-key",
    email: "dev@example.com",
    password: "hunter2",
    passphrase: "shared passphrase",
  };

  await withMachine(async (store) => {
    const engine = createSyncEngine(store, backend);
    await engine.login(credentials);
    store.save(lessonInput());

    const status = await engine.status();
    assert.equal(status.pendingPushCount, 1);
    assert.equal(status.health.state, "unsynced_changes");
    assert.equal(status.lastSuccessfulSyncAt, undefined);
  })();
});

test("push from one machine and pull on another applies the lesson", async () => {
  const backend = new FakeBackend();
  backend.grantEntitlement("dev@example.com");
  const credentials = {
    supabaseUrl: "https://example.supabase.co",
    supabaseAnonKey: "anon-key",
    email: "dev@example.com",
    password: "hunter2",
    passphrase: "shared passphrase",
  };

  let lessonId = "";
  await withMachine(async (storeA) => {
    const engineA = createSyncEngine(storeA, backend);
    await engineA.login(credentials);
    const saved = storeA.save(lessonInput());
    lessonId = saved.id;
    const result = await engineA.push();
    assert.equal(result.pushed, 1);
  })();

  await withMachine(async (storeB) => {
    const engineB = createSyncEngine(storeB, backend);
    await engineB.login(credentials);
    const result = await engineB.pull();
    assert.equal(result.applied, 1);
    const status = await engineB.status();
    assert.equal(status.lastSuccessfulSyncAt !== undefined, true);
    assert.equal(status.pendingPushCount, 0);
    const synced = storeB.get(lessonId);
    assert.ok(synced);
    assert.equal(synced?.title, "Hydration mismatch");
  })();
});

test("pulled remote lessons are not counted as pending local uploads", async () => {
  const backend = new FakeBackend();
  backend.grantEntitlement("dev@example.com");
  const credentials = {
    supabaseUrl: "https://example.supabase.co",
    supabaseAnonKey: "anon-key",
    email: "dev@example.com",
    password: "hunter2",
    passphrase: "shared passphrase",
  };

  let lessonId = "";
  await withMachine(async (storeA) => {
    const engineA = createSyncEngine(storeA, backend);
    await engineA.login(credentials);
    const saved = storeA.save(lessonInput());
    lessonId = saved.id;
    await engineA.push();
  })();

  await withMachine(async (storeB) => {
    const engineB = createSyncEngine(storeB, backend);
    await engineB.login(credentials);
    await engineB.pull();

    const status = await engineB.status();
    assert.equal(status.pendingPushCount, 0);
    assert.equal(storeB.get(lessonId)?.title, "Hydration mismatch");
  })();
});

test("pull does not overwrite a locally newer conflicting edit", async () => {
  const backend = new FakeBackend();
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
    const saved = a.store.save(lessonInput());
    const lessonId = saved.id;
    await engineA.push();

    b.use();
    const engineB = createSyncEngine(b.store, backend);
    await engineB.login(credentials);
    await engineB.pull();
    assert.equal(b.store.get(lessonId)?.title, "Hydration mismatch");

    a.use();
    a.store.update(lessonId, { title: "Remote edit from A" });
    await engineA.push();

    b.use();
    b.store.update(lessonId, { title: "Local edit from B" });
    await engineB.pull();

    assert.equal(b.store.get(lessonId)?.title, "Local edit from B");
  } finally {
    a.cleanup();
    b.cleanup();
  }
});

test("pending pushes survive a store restart", async () => {
  const backend = new FakeBackend();
  backend.grantEntitlement("dev@example.com");
  const credentials = {
    supabaseUrl: "https://example.supabase.co",
    supabaseAnonKey: "anon-key",
    email: "dev@example.com",
    password: "hunter2",
    passphrase: "shared passphrase",
  };

  const directory = fs.mkdtempSync(path.join(os.tmpdir(), "fixmind-sync-restart-"));
  const previousDataDir = process.env.FIXMIND_DATA_DIR;
  process.env.FIXMIND_DATA_DIR = directory;
  try {
    const first = createLessonStore(path.join(directory, "test.db"));
    const loginEngine = createSyncEngine(first, backend);
    await loginEngine.login(credentials);
    first.save(lessonInput());
    first.close();

    const second = createLessonStore(path.join(directory, "test.db"));
    const engine = createSyncEngine(second, backend);
    assert.equal((await engine.status()).pendingPushCount, 1);
    await engine.push();
    assert.equal((await engine.status()).pendingPushCount, 0);
    second.close();
  } finally {
    if (previousDataDir === undefined) delete process.env.FIXMIND_DATA_DIR;
    else process.env.FIXMIND_DATA_DIR = previousDataDir;
    fs.rmSync(directory, { recursive: true, force: true });
  }
});

test("pulled lessons with an unexpected shape are rejected", () => {
  const valid = {
    id: "lesson-1",
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
    tool: "claude",
    projectPath: "/tmp/project",
    title: "Title",
    originalPrompt: "",
    problem: "Problem",
    mistake: "Mistake",
    rootCause: "Root cause",
    fixSummary: "Fix",
    understanding: "unknown",
    nextReviewAt: "2026-01-02T00:00:00.000Z",
    status: "active",
    reviewCount: 0,
    concepts: [],
    filesChanged: [],
    reviewQuestions: [],
    tags: [],
    context: null,
  };
  assert.equal(isSyncedLesson(valid), true);
  assert.equal(isSyncedLesson({ ...valid, title: 42 }), false);
  assert.equal(isSyncedLesson({ ...valid, concepts: "not-an-array" }), false);
  assert.equal(isSyncedLesson({ ...valid, howToSpot: { nested: true } }), false);
  assert.equal(isSyncedLesson({ ...valid, reviewCount: Number.NaN }), false);
  assert.equal(isSyncedLesson(null), false);
  assert.equal(isSyncedLesson([valid]), false);
});
