import { createCipheriv, createDecipheriv, randomBytes, scryptSync } from "node:crypto";

const SALT_BYTES = 16;
const IV_BYTES = 12;
const KEY_BYTES = 32;
const AUTH_TAG_BYTES = 16;

interface ScryptParams {
  N: number;
  r: number;
  p: number;
}

const LEGACY_SCRYPT: ScryptParams = { N: 2 ** 14, r: 8, p: 1 };
const CURRENT_SCRYPT: ScryptParams = { N: 2 ** 17, r: 8, p: 1 };
const MAX_SCRYPT_N = 2 ** 18;
const MAX_SCRYPT_R = 8;
const MAX_SCRYPT_P = 1;
const SALT_PREFIX = "scrypt";

export const MIN_PASSPHRASE_LENGTH = 12;

export function generateSalt(): string {
  const { N, r, p } = CURRENT_SCRYPT;
  return [SALT_PREFIX, N, r, p, randomBytes(SALT_BYTES).toString("base64")].join("$");
}

export function isLegacySalt(value: string): boolean {
  return !value.startsWith(`${SALT_PREFIX}$`);
}

function parseSalt(value: string): { salt: Buffer; params: ScryptParams } {
  if (isLegacySalt(value)) {
    return { salt: Buffer.from(value, "base64"), params: LEGACY_SCRYPT };
  }
  const parts = value.split("$");
  const [N, r, p] = parts.slice(1, 4).map((part) => Number(part));
  const encoded = parts[4];
  const valid =
    parts.length === 5 &&
    Number.isInteger(N) &&
    Number.isInteger(r) &&
    Number.isInteger(p) &&
    N >= 2 &&
    N <= MAX_SCRYPT_N &&
    (N & (N - 1)) === 0 &&
    r >= 1 &&
    r <= MAX_SCRYPT_R &&
    p >= 1 &&
    p <= MAX_SCRYPT_P &&
    Boolean(encoded);
  if (!valid) {
    throw new Error("Unsupported sync key settings. Update Fixmind and try again.");
  }
  return { salt: Buffer.from(encoded, "base64"), params: { N, r, p } };
}

export function deriveKey(passphrase: string, storedSalt: string): Buffer {
  const { salt, params } = parseSalt(storedSalt);
  const maxmem = 128 * params.N * params.r + 32 * 1024 * 1024;
  return scryptSync(passphrase, salt, KEY_BYTES, { ...params, maxmem });
}

export interface EncryptedPayload {
  iv: string;
  ciphertext: string;
}

export function encrypt(plaintext: string, key: Buffer): EncryptedPayload {
  const iv = randomBytes(IV_BYTES);
  const cipher = createCipheriv("aes-256-gcm", key, iv, { authTagLength: AUTH_TAG_BYTES });
  const encrypted = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return {
    iv: iv.toString("base64"),
    ciphertext: Buffer.concat([encrypted, tag]).toString("base64"),
  };
}

export function decrypt(payload: EncryptedPayload, key: Buffer): string {
  const iv = Buffer.from(payload.iv, "base64");
  const combined = Buffer.from(payload.ciphertext, "base64");
  if (iv.length !== IV_BYTES || combined.length < AUTH_TAG_BYTES) {
    throw new Error("Encrypted payload is malformed.");
  }
  const tag = combined.subarray(combined.length - AUTH_TAG_BYTES);
  const encrypted = combined.subarray(0, combined.length - AUTH_TAG_BYTES);
  const decipher = createDecipheriv("aes-256-gcm", key, iv, { authTagLength: AUTH_TAG_BYTES });
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(encrypted), decipher.final()]).toString("utf8");
}
