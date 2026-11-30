import assert from "node:assert/strict";
import { randomBytes, scryptSync } from "node:crypto";
import test from "node:test";
import { decrypt, deriveKey, encrypt, generateSalt } from "../src/crypto.js";

test("encrypt/decrypt round-trips with the correct key", () => {
  const salt = generateSalt();
  const key = deriveKey("correct horse battery staple", salt);
  const payload = encrypt("hello fixmind", key);
  assert.equal(decrypt(payload, key), "hello fixmind");
});

test("decrypt fails with the wrong passphrase", () => {
  const salt = generateSalt();
  const key = deriveKey("correct horse battery staple", salt);
  const wrongKey = deriveKey("wrong passphrase", salt);
  const payload = encrypt("hello fixmind", key);
  assert.throws(() => decrypt(payload, wrongKey));
});

test("same passphrase and salt derive the same key", () => {
  const salt = generateSalt();
  const keyA = deriveKey("shared passphrase", salt);
  const keyB = deriveKey("shared passphrase", salt);
  assert.equal(keyA.toString("base64"), keyB.toString("base64"));
});

test("salts for new accounts carry the stronger key settings", () => {
  const salt = generateSalt();
  assert.match(salt, /^scrypt\$131072\$8\$1\$[A-Za-z0-9+/]+=*$/);
});

test("accounts created before key settings were stored derive exactly the same key", () => {
  const legacySalt = randomBytes(16).toString("base64");
  const expected = scryptSync(
    "correct horse battery staple",
    Buffer.from(legacySalt, "base64"),
    32,
    {
      N: 16384,
      r: 8,
      p: 1,
    },
  );
  assert.equal(
    deriveKey("correct horse battery staple", legacySalt).toString("base64"),
    expected.toString("base64"),
  );
});

test("tampered or unknown key settings are rejected instead of used", () => {
  for (const salt of [
    "scrypt$1073741824$8$1$c2FsdA==",
    "scrypt$1000$8$1$c2FsdA==",
    "scrypt$16384$999$1$c2FsdA==",
    "scrypt$16384$8$1$",
    "scrypt$abc$8$1$c2FsdA==",
  ]) {
    assert.throws(() => deriveKey("passphrase", salt), /Unsupported sync key settings/, salt);
  }
});

test("decrypt rejects a modified ciphertext or authentication tag", () => {
  const key = deriveKey("correct horse battery staple", generateSalt());
  const payload = encrypt("hello fixmind", key);
  const bytes = Buffer.from(payload.ciphertext, "base64");

  const flippedBody = Buffer.from(bytes);
  flippedBody[0] ^= 0x01;
  assert.throws(() => decrypt({ ...payload, ciphertext: flippedBody.toString("base64") }, key));

  const flippedTag = Buffer.from(bytes);
  flippedTag[flippedTag.length - 1] ^= 0x01;
  assert.throws(() => decrypt({ ...payload, ciphertext: flippedTag.toString("base64") }, key));
});

test("decrypt rejects truncated tags and malformed IVs instead of weakening verification", () => {
  const key = deriveKey("correct horse battery staple", generateSalt());
  const payload = encrypt("hello fixmind", key);
  const bytes = Buffer.from(payload.ciphertext, "base64");

  assert.throws(
    () => decrypt({ ...payload, ciphertext: bytes.subarray(0, 8).toString("base64") }, key),
    /malformed/,
  );
  assert.throws(
    () => decrypt({ ...payload, iv: Buffer.alloc(8).toString("base64") }, key),
    /malformed/,
  );
});

test("server-supplied key settings above the client caps are rejected", () => {
  for (const salt of [
    "scrypt$524288$8$1$c2FsdA==",
    "scrypt$131072$16$1$c2FsdA==",
    "scrypt$131072$8$2$c2FsdA==",
  ]) {
    assert.throws(() => deriveKey("passphrase", salt), /Unsupported sync key settings/, salt);
  }
});
