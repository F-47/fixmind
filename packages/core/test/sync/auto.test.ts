import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import {
  autoPullOnStart,
  autoPushAfterSave,
  createSyncEngine,
  scheduleAutoPush,
} from "../../src/sync/index.js";
import {
  awaitFlushed,
  entitledMachine,
  FakeBackend,
  FlakyBackend,
  lessonInput,
  withMachine,
} from "./fakes.js";

test("free accounts skip auto sync without touching the backend", async () => {
  const backend = new FakeBackend();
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

    const originalFetch = globalThis.fetch;
    globalThis.fetch = async () => {
      throw new Error("auto sync should not reach the network for free accounts");
    };

    try {
      await autoPullOnStart(store);
      await autoPushAfterSave(store);
    } finally {
      globalThis.fetch = originalFetch;
    }
  })();
});

test("scheduleAutoPush pushes pending lessons in the background", async () => {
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
    const saved = store.save(lessonInput());

    assert.equal((await engine.status()).pendingPushCount, 1);
    const handle = scheduleAutoPush(store, { backend, debounceMs: 0 });
    await awaitFlushed(handle);

    assert.equal(backend.upsertCalls, 1);
    assert.equal((await engine.status()).pendingPushCount, 0);
    const userLessons = [...backend.lessons.values()].find((lessons) => lessons.has(saved.id));
    assert.ok(userLessons);
  })();
});

test("scheduleAutoPush coalesces rapid saves into one push", async () => {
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
    store.save(lessonInput({ title: "Second lesson" }));

    const first = scheduleAutoPush(store, { backend, debounceMs: 0 });
    const second = scheduleAutoPush(store, { backend, debounceMs: 0 });
    await awaitFlushed(first, second);

    assert.equal(backend.upsertCalls, 1);
    assert.equal((await engine.status()).pendingPushCount, 0);
    const userLessons = [...backend.lessons.values()][0];
    assert.equal(userLessons?.size, 2);
  })();
});

test("scheduleAutoPush skips unentitled accounts without scheduling", async () => {
  const backend = new FakeBackend();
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

    const originalFetch = globalThis.fetch;
    globalThis.fetch = async () => {
      throw new Error("auto sync should not reach the network for free accounts");
    };

    try {
      const handle = scheduleAutoPush(store, { backend, debounceMs: 0 });
      await awaitFlushed(handle);
    } finally {
      globalThis.fetch = originalFetch;
    }

    assert.equal(backend.upsertCalls, 0);
  })();
});

test("a failed background push records the sync error and retries later", async () => {
  const backend = new FlakyBackend();
  backend.failuresRemaining = 1;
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
    const saved = store.save(lessonInput());

    const failed = scheduleAutoPush(store, { backend, debounceMs: 0 });
    await awaitFlushed(failed);

    assert.match((await engine.status()).lastSyncError ?? "", /network unavailable/);
    assert.equal((await engine.status()).pendingPushCount, 1);

    const retry = scheduleAutoPush(store, { backend, debounceMs: 0 });
    await awaitFlushed(retry);

    assert.equal((await engine.status()).pendingPushCount, 0);
    const userLessons = [...backend.lessons.values()].find((lessons) => lessons.has(saved.id));
    assert.ok(userLessons);
  })();
});

test("auto-push warns instead of throwing when the sync config is unreadable", async () => {
  await withMachine(async (store) => {
    fs.writeFileSync(path.join(process.env.FIXMIND_DATA_DIR ?? "", "sync.json"), "{not json");
    const originalError = console.error;
    const warnings: string[] = [];
    console.error = (message: string) => warnings.push(message);
    try {
      await autoPushAfterSave(store);
    } finally {
      console.error = originalError;
    }
    assert.equal(warnings.length, 1);
    assert.match(warnings[0], /auto-sync push failed/);
  })();
});

test("auto-sync stays quiet when the session has expired", async () => {
  await entitledMachine(
    (backend) => {
      backend.refreshSession = async () => {
        throw new Error("Sync auth error: Invalid Refresh Token: Refresh Token Not Found");
      };
    },
    ({ warnings, backend }) => {
      assert.deepEqual(warnings, []);
      assert.equal(backend.upsertCalls, 0);
    },
  )();
});

test("auto-sync stays quiet when the subscription is no longer active", async () => {
  await entitledMachine(
    (backend) => backend.grantEntitlement("dev@example.com", { plan: "pro", status: "canceled" }),
    ({ warnings, backend }) => {
      assert.deepEqual(warnings, []);
      assert.equal(backend.upsertCalls, 0);
    },
  )();
});

test("auto-sync warns when the session check hits a network or server error", async () => {
  await entitledMachine(
    (backend) => {
      backend.refreshSession = async () => {
        throw new Error("Sync auth error: fetch failed");
      };
    },
    ({ warnings, backend }) => {
      assert.equal(warnings.length, 2);
      assert.match(
        warnings[0],
        /auto-sync push skipped, the sync service could not be checked: .*fetch failed/,
      );
      assert.match(warnings[1], /auto-sync pull skipped, the sync service could not be checked/);
      assert.equal(backend.upsertCalls, 0);
    },
  )();
});

test("auto-sync warns when the entitlement check fails", async () => {
  await entitledMachine(
    (backend) => {
      backend.getEntitlement = async () => {
        throw new Error("Entitlement check failed: upstream returned 500");
      };
    },
    ({ warnings, backend }) => {
      assert.equal(warnings.length, 2);
      assert.match(warnings[0], /push skipped.*Entitlement check failed: upstream returned 500/);
      assert.equal(backend.upsertCalls, 0);
    },
  )();
});

test("a failed auto-push warns without throwing", async () => {
  await entitledMachine(
    (backend) => {
      backend.upsertLessons = async () => {
        throw new Error("upstream returned 503");
      };
    },
    ({ warnings }) => {
      assert.equal(warnings.length, 1);
      assert.match(warnings[0], /auto-sync push failed .*upstream returned 503/);
    },
  )();
});
