import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import test from "node:test";
import { deriveKey, encrypt } from "../../src/crypto.js";
import { writeSyncConfig } from "../../src/sync/config.js";
import { createSyncEngine } from "../../src/sync/index.js";
import { FakeBackend, lessonInput, withMachine } from "./fakes.js";

test("login succeeds but reports unentitled when no entitlement exists", async () => {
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
    const result = await engine.login(credentials);
    assert.equal(result.entitled, false);
    assert.equal((await engine.status()).loggedIn, true);
    await assert.rejects(engine.push(), /requires an active Pro or Team plan/);
  })();
});

test("unentitled login defers remote sync setup until the account is entitled", async () => {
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
    const login = await engine.login(credentials);
    assert.equal(login.entitled, false);
    assert.equal(backend.records.size, 0);

    await assert.rejects(engine.push(), /requires an active Pro or Team plan/);
    assert.equal(backend.records.size, 0);

    backend.grantEntitlement("dev@example.com");
    store.save(lessonInput());
    const pushed = await engine.push();
    assert.equal(pushed.pushed, 1);
    assert.equal(backend.records.size, 1);
  })();

  await withMachine(async (store) => {
    const engine = createSyncEngine(store, backend);
    const login = await engine.login(credentials);
    assert.equal(login.entitled, true);
    const pulled = await engine.pull();
    assert.equal(pulled.applied, 1);
  })();
});

test("a second unentitled login rejects a different passphrase", async () => {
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
    await assert.rejects(
      engine.login({ ...credentials, passphrase: "wrong passphrase" }),
      /Incorrect passphrase/,
    );
  })();
});

test("login succeeds but reports unentitled when the entitlement is canceled", async () => {
  const backend = new FakeBackend();
  backend.grantEntitlement("dev@example.com", { plan: "pro", status: "canceled" });
  const credentials = {
    supabaseUrl: "https://example.supabase.co",
    supabaseAnonKey: "anon-key",
    email: "dev@example.com",
    password: "hunter2",
    passphrase: "shared passphrase",
  };

  await withMachine(async (store) => {
    const engine = createSyncEngine(store, backend);
    const result = await engine.login(credentials);
    assert.equal(result.entitled, false);
  })();
});

test("login reports an active but expired entitlement as unentitled", async () => {
  const backend = new FakeBackend();
  backend.grantEntitlement("dev@example.com", {
    plan: "pro",
    status: "active",
    currentPeriodEnd: "2020-01-01T00:00:00.000Z",
  });
  const credentials = {
    supabaseUrl: "https://example.supabase.co",
    supabaseAnonKey: "anon-key",
    email: "dev@example.com",
    password: "hunter2",
    passphrase: "shared passphrase",
  };

  await withMachine(async (store) => {
    const engine = createSyncEngine(store, backend);
    const result = await engine.login(credentials);
    assert.equal(result.entitled, false);
  })();
});

test("login backfills existing local lessons after the first sync login", async () => {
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
    const saved = store.save(lessonInput());
    const engine = createSyncEngine(store, backend);
    const result = await engine.login(credentials);
    assert.equal(result.entitled, true);

    const userLessons = [...backend.lessons.values()].find((lessons) => lessons.has(saved.id));
    assert.ok(userLessons);
    assert.equal(userLessons?.size, 1);
  })();
});

test("login rejects the wrong passphrase on a second machine", async () => {
  const backend = new FakeBackend();
  backend.grantEntitlement("dev@example.com");
  const credentials = {
    supabaseUrl: "https://example.supabase.co",
    supabaseAnonKey: "anon-key",
    email: "dev@example.com",
    password: "hunter2",
  };

  await withMachine(async (storeA) => {
    const engineA = createSyncEngine(storeA, backend);
    await engineA.login({ ...credentials, passphrase: "right passphrase" });
  })();

  await assert.rejects(
    withMachine(async (storeB) => {
      const engineB = createSyncEngine(storeB, backend);
      await engineB.login({ ...credentials, passphrase: "wrong passphrase" });
    })(),
    /Incorrect passphrase/,
  );
});

test("a new sync account requires a passphrase of at least 12 characters", async () => {
  const backend = new FakeBackend();
  backend.grantEntitlement("dev@example.com");
  await withMachine(async (store) => {
    const engine = createSyncEngine(store, backend);
    await assert.rejects(
      engine.login({
        supabaseUrl: "https://example.supabase.co",
        supabaseAnonKey: "anon-key",
        email: "dev@example.com",
        password: "hunter2",
        passphrase: "short",
      }),
      /at least 12 characters/,
    );
    assert.equal(backend.records.size, 0, "no account is created with a weak passphrase");
  })();
});

test("an account created with the legacy key settings still unlocks with a short passphrase", async () => {
  const backend = new FakeBackend();
  backend.grantEntitlement("dev@example.com");
  const credentials = {
    supabaseUrl: "https://example.supabase.co",
    supabaseAnonKey: "anon-key",
    email: "dev@example.com",
    password: "hunter2",
    passphrase: "short",
  };
  await backend.signUp(credentials.email, credentials.password);
  const { userId } = await backend.signIn(credentials.email, credentials.password);
  const legacySalt = randomBytes(16).toString("base64");
  const verifier = encrypt("fixmind-sync-verify", deriveKey(credentials.passphrase, legacySalt));
  backend.records.set(userId, {
    salt: legacySalt,
    verifierCiphertext: verifier.ciphertext,
    verifierIv: verifier.iv,
  });

  await withMachine(async (store) => {
    const engine = createSyncEngine(store, backend);
    await engine.login(credentials);
    await assert.rejects(
      engine.login({ ...credentials, passphrase: "wrong" }),
      /Incorrect passphrase/,
    );
  })();
});

test("a new sync account gets a fresh salt instead of a legacy one left in local config", async () => {
  const backend = new FakeBackend();
  backend.grantEntitlement("dev@example.com");
  const credentials = {
    supabaseUrl: "https://example.supabase.co",
    supabaseAnonKey: "anon-key",
    email: "dev@example.com",
    password: "hunter2",
    passphrase: "a long enough passphrase",
  };
  await backend.signUp(credentials.email, credentials.password);
  const { userId } = await backend.signIn(credentials.email, credentials.password);

  await withMachine(async (store) => {
    const legacySalt = randomBytes(16).toString("base64");
    writeSyncConfig({
      supabaseUrl: credentials.supabaseUrl,
      supabaseAnonKey: credentials.supabaseAnonKey,
      email: credentials.email,
      userId,
      accessToken: "old-access",
      refreshToken: "old-refresh",
      salt: legacySalt,
      keyBase64: deriveKey("a forgotten passphrase", legacySalt).toString("base64"),
    });

    const engine = createSyncEngine(store, backend);
    await engine.login(credentials);

    const record = backend.records.get(userId);
    assert.ok(record?.salt.startsWith("scrypt$"), record?.salt);
    assert.notEqual(record?.salt, legacySalt);
  })();
});

test("the passphrase minimum counts characters, not UTF-16 code units", async () => {
  const backend = new FakeBackend();
  backend.grantEntitlement("dev@example.com");
  await withMachine(async (store) => {
    const engine = createSyncEngine(store, backend);
    await assert.rejects(
      engine.login({
        supabaseUrl: "https://example.supabase.co",
        supabaseAnonKey: "anon-key",
        email: "dev@example.com",
        password: "hunter2",
        passphrase: String.fromCodePoint(0x1f511).repeat(6),
      }),
      /at least 12 characters/,
    );
  })();
});
