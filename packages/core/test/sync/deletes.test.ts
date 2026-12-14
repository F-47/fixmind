import assert from "node:assert/strict";
import test from "node:test";
import { createSyncEngine } from "../../src/sync/index.js";
import {
  FakeBackend,
  FlakyBackend,
  injectRemoteDeletion,
  later,
  lessonInput,
  machine,
  postgresTimestamp,
  withMachine,
  withTwoDevices,
} from "./fakes.js";

test("a deleted lesson is removed on the other device and not pushed back", async () => {
  await withTwoDevices(async ({ a, b, lessonId }) => {
    a.use();
    a.store.delete(lessonId);
    assert.equal((await a.engine.status()).pendingPushCount, 1);
    await a.engine.push();
    assert.deepEqual(a.store.tombstones(), []);

    b.use();
    const result = await b.engine.pull();
    assert.equal(result.applied, 1);
    assert.equal(b.store.get(lessonId), undefined);
    assert.deepEqual(b.store.tombstones(), []);
    assert.equal((await b.engine.status()).pendingPushCount, 0);
  });
});

test("a fresh device does not get back a lesson deleted elsewhere", async () => {
  await withTwoDevices(async ({ backend, a, lessonId }) => {
    a.use();
    a.store.delete(lessonId);
    await a.engine.push();

    const fresh = machine();
    try {
      fresh.use();
      const engine = createSyncEngine(fresh.store, backend);
      await engine.login({
        supabaseUrl: "https://example.supabase.co",
        supabaseAnonKey: "anon-key",
        email: "dev@example.com",
        password: "hunter2",
        passphrase: "shared passphrase",
      });
      await engine.pull();
      assert.equal(fresh.store.get(lessonId), undefined);
    } finally {
      fresh.cleanup();
    }
  });
});

test("reset deletes every lesson on the other device too", async () => {
  await withTwoDevices(async ({ a, b }) => {
    a.use();
    a.store.save(lessonInput({ title: "Second lesson" }));
    await a.engine.push();
    b.use();
    await b.engine.pull();
    assert.equal(b.store.list().length, 2);

    a.use();
    a.store.reset();
    assert.equal(a.store.tombstones().length, 2);
    await a.engine.push();

    b.use();
    await b.engine.pull();
    assert.equal(b.store.list().length, 0);
  });
});

test("a tombstone stays until the cloud accepts it", async () => {
  const backend = new FlakyBackend();
  await withTwoDevices(async ({ a, lessonId }) => {
    a.use();
    a.store.delete(lessonId);
    backend.failuresRemaining = 1;
    await assert.rejects(a.engine.push(), /network unavailable/);
    assert.equal(a.store.tombstones().length, 1);

    await a.engine.push();
    assert.deepEqual(a.store.tombstones(), []);
    const row = backend.lessons.get([...backend.lessons.keys()][0])?.get(lessonId);
    assert.equal(row?.deleted, true);
  }, backend);
});

test("deletions made while sync is off are pushed once sync is on", async () => {
  await withMachine(async (store) => {
    const backend = new FakeBackend();
    backend.grantEntitlement("dev@example.com");
    const saved = store.save(lessonInput());
    store.delete(saved.id);
    assert.equal(store.tombstones().length, 1);

    const engine = createSyncEngine(store, backend);
    await engine.login({
      supabaseUrl: "https://example.supabase.co",
      supabaseAnonKey: "anon-key",
      email: "dev@example.com",
      password: "hunter2",
      passphrase: "shared passphrase",
    });
    await engine.push();
    const row = [...backend.lessons.values()][0]?.get(saved.id);
    assert.equal(row?.deleted, true);
    assert.deepEqual(store.tombstones(), []);
  })();
});

test("an edit made after a remote delete wins and brings the lesson back", async () => {
  await withTwoDevices(async ({ backend, a, b, lessonId }) => {
    a.use();
    a.store.delete(lessonId);
    await a.engine.push();

    await later();
    b.use();
    b.store.update(lessonId, { title: "Edited after the delete" });
    await b.engine.pull();
    assert.equal(b.store.get(lessonId)?.title, "Edited after the delete");
    await b.engine.push();
    const row = [...backend.lessons.values()][0]?.get(lessonId);
    assert.equal(row?.deleted, false);

    a.use();
    await a.engine.pull();
    assert.equal(a.store.get(lessonId)?.title, "Edited after the delete");
  });
});

test("a delete made after a remote edit wins over that edit", async () => {
  await withTwoDevices(async ({ a, b, lessonId }) => {
    b.use();
    b.store.update(lessonId, { title: "Edited before the delete" });
    await b.engine.push();

    await later();
    a.use();
    a.store.delete(lessonId);
    await a.engine.pull();
    assert.equal(a.store.get(lessonId), undefined);
    assert.equal(a.store.tombstones().length, 1);
    await a.engine.push();

    b.use();
    await b.engine.pull();
    assert.equal(b.store.get(lessonId), undefined);
  });
});

test("a remote edit newer than a local unpushed delete restores the lesson", async () => {
  await withTwoDevices(async ({ a, b, lessonId }) => {
    a.use();
    a.store.delete(lessonId);

    await later();
    b.use();
    b.store.update(lessonId, { title: "Edited after the delete" });
    await b.engine.push();

    a.use();
    await a.engine.pull();
    assert.equal(a.store.get(lessonId)?.title, "Edited after the delete");
    assert.deepEqual(a.store.tombstones(), []);
  });
});

test("a device with only a pending deletion pushes it", async () => {
  await withTwoDevices(async ({ backend, a, lessonId }) => {
    a.use();
    assert.equal((await a.engine.status()).pendingPushCount, 0);
    a.store.delete(lessonId);
    assert.equal((await a.engine.status()).pendingPushCount, 1);

    const upsertsBefore = backend.upsertCalls;
    const result = await a.engine.push();

    assert.equal(result.pushed, 1);
    assert.equal(backend.upsertCalls, upsertsBefore + 1);
    const row = [...backend.lessons.values()][0]?.get(lessonId);
    assert.equal(row?.deleted, true);
    assert.equal((await a.engine.status()).pendingPushCount, 0);
    assert.equal((await a.engine.push()).pushed, 0);
  });
});

test("a remote deletion at the same instant as a local edit wins, whatever the timestamp format", async () => {
  await withTwoDevices(async ({ backend, b, lessonId }) => {
    b.use();
    await later();
    const edited = b.store.update(lessonId, { title: "Edited locally" });
    injectRemoteDeletion(backend, lessonId, postgresTimestamp(edited.updatedAt));
    await b.engine.pull();
    assert.equal(b.store.get(lessonId), undefined);
  });
});

test("an older remote deletion in another UTC offset does not beat a newer local edit", async () => {
  await withTwoDevices(async ({ backend, b, lessonId }) => {
    b.use();
    await later();
    const edited = b.store.update(lessonId, { title: "Edited locally" });
    const justBeforeTheEdit = new Date(Date.parse(edited.updatedAt) - 1).toISOString();
    injectRemoteDeletion(backend, lessonId, postgresTimestamp(justBeforeTheEdit, 2));
    await b.engine.pull();
    assert.equal(b.store.get(lessonId)?.title, "Edited locally");
  });
});

test("the next pull starts after the latest change, whatever the timestamp format", async () => {
  await withTwoDevices(async ({ backend, b }) => {
    b.use();
    const lastPull = Date.parse((await b.engine.status()).lastPulledAt ?? "");
    const latestChange = new Date(lastPull + 60_000).toISOString();
    const earlierChange = new Date(lastPull + 30_000).toISOString();
    injectRemoteDeletion(backend, "deleted-later", postgresTimestamp(latestChange));
    injectRemoteDeletion(backend, "deleted-earlier", postgresTimestamp(earlierChange, 2));

    await b.engine.pull();

    const nextPullStart = (await b.engine.status()).lastPulledAt ?? "";
    assert.equal(Date.parse(nextPullStart), Date.parse(latestChange));
  });
});

test("a deletion the sync server made up without the passphrase key is ignored", async () => {
  await withTwoDevices(async ({ backend, b, lessonId }) => {
    b.use();
    const rows = [...backend.lessons.values()][0];
    assert.ok(rows);
    const forgedAt = new Date(Date.now() + 60_000).toISOString();
    rows.set(lessonId, {
      lessonId,
      ciphertext: "forged",
      iv: "forged",
      updatedAt: forgedAt,
      deleted: true,
      syncedAt: forgedAt,
    });

    const result = await b.engine.pull();

    assert.ok(b.store.get(lessonId));
    assert.equal(result.skipped, 1);
  });
});

test("an edit pushed late from another device is still pulled", async () => {
  await withTwoDevices(async ({ a, b, lessonId }) => {
    a.use();
    a.store.update(lessonId, { title: "Edited offline" });
    await later();

    b.use();
    b.store.save(lessonInput({ title: "Newer lesson from B" }));
    await b.engine.push();
    await b.engine.pull();

    a.use();
    await a.engine.push();

    b.use();
    await b.engine.pull();
    assert.equal(b.store.get(lessonId)?.title, "Edited offline");
  });
});
