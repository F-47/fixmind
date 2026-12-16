import {
  decrypt,
  deriveKey,
  encrypt,
  generateSalt,
  isLegacySalt,
  MIN_PASSPHRASE_LENGTH,
} from "../crypto.js";
import { PRICING_URL, type SyncBackend, type SyncUserRecord } from "./backend.js";
import type { SyncConfig } from "./config.js";
import { SESSION_EXPIRED_MESSAGE, SessionExpiredError, type SessionTokens } from "./session.js";

export interface AccountKey {
  key: Buffer;
  salt: string;
  keyId?: string;
}

const VERIFIER_PLAINTEXT = "fixmind-sync-verify";

function verifierMatches(
  record: { verifierIv: string; verifierCiphertext: string },
  key: Buffer,
): boolean {
  try {
    return (
      decrypt({ iv: record.verifierIv, ciphertext: record.verifierCiphertext }, key) ===
      VERIFIER_PLAINTEXT
    );
  } catch {
    return false;
  }
}

export function createKey(passphrase: string): { key: Buffer; salt: string } {
  if ([...passphrase].length < MIN_PASSPHRASE_LENGTH) {
    throw new Error(
      `Choose a sync passphrase of at least ${MIN_PASSPHRASE_LENGTH} characters. A short phrase of a few words works well.`,
    );
  }
  const salt = generateSalt();
  return { key: deriveKey(passphrase, salt), salt };
}

export function userRecord(key: Buffer, salt: string): SyncUserRecord {
  const verifier = encrypt(VERIFIER_PLAINTEXT, key);
  return { salt, verifierCiphertext: verifier.ciphertext, verifierIv: verifier.iv };
}

export function isAuthError(error: unknown): boolean {
  if (error instanceof SessionExpiredError) return true;
  const message = error instanceof Error ? error.message : String(error);
  return isAuthErrorMessage(message);
}

export function isAuthErrorMessage(message: string): boolean {
  return (
    message === SESSION_EXPIRED_MESSAGE ||
    /invalid refresh token|refresh token not found|jwt expired|session not found/i.test(message)
  );
}

export async function isEntitled(
  activeBackend: SyncBackend,
  sessionTokens: SessionTokens,
): Promise<boolean> {
  const entitlement = await activeBackend.getEntitlement(sessionTokens);
  if (entitlement?.status !== "active") return false;
  if (!entitlement.currentPeriodEnd) return true;

  const expiresAt = Date.parse(entitlement.currentPeriodEnd);
  return Number.isFinite(expiresAt) && expiresAt > Date.now();
}

export function requireEntitlement(entitled: boolean): void {
  if (!entitled) {
    throw new Error(
      `Fixmind sync requires an active Pro or Team plan. Subscribe at ${PRICING_URL}, then run \`npx fixmind sync push\` (or \`pull\`) again.`,
    );
  }
}

export async function findSavedKey({
  activeBackend,
  userId,
  sessionTokens,
  entitled,
  savedConfig,
}: {
  activeBackend: SyncBackend;
  userId: string;
  sessionTokens: SessionTokens;
  entitled: boolean;
  savedConfig: SyncConfig | undefined;
}): Promise<AccountKey | undefined> {
  if (savedConfig?.userId !== userId || !savedConfig.salt || !savedConfig.keyBase64)
    return undefined;

  const saved = { key: Buffer.from(savedConfig.keyBase64, "base64"), salt: savedConfig.salt };
  const record = await activeBackend.getUserRecord(userId, sessionTokens);
  if (record)
    return verifierMatches(record, saved.key) ? { ...saved, keyId: record.keyId } : undefined;

  // The server hides the record from accounts without a plan; the next sync checks the key.
  return entitled || isLegacySalt(saved.salt) ? undefined : saved;
}

export async function establishKey({
  activeBackend,
  userId,
  sessionTokens,
  passphrase,
  entitled,
  previousConfig,
}: {
  activeBackend: SyncBackend;
  userId: string;
  sessionTokens: SessionTokens;
  passphrase: string;
  entitled: boolean;
  previousConfig: SyncConfig | undefined;
}): Promise<AccountKey> {
  const record = await activeBackend.getUserRecord(userId, sessionTokens);
  if (record) {
    const key = deriveKey(passphrase, record.salt);
    if (!verifierMatches(record, key))
      throw new Error("Incorrect passphrase for this sync account.");
    return { key, salt: record.salt, keyId: record.keyId };
  }

  const remoteSetup = async (key: Buffer, salt: string): Promise<void> => {
    if (!entitled) return;
    await activeBackend.createUserRecord(userId, sessionTokens, userRecord(key, salt));
  };

  const local = previousConfig;
  if (
    local &&
    local.userId === userId &&
    local.salt &&
    local.keyBase64 &&
    !isLegacySalt(local.salt)
  ) {
    const localKey = deriveKey(passphrase, local.salt);
    if (localKey.toString("base64") !== local.keyBase64) {
      throw new Error("Incorrect passphrase for this sync account.");
    }
    await remoteSetup(localKey, local.salt);
    return { key: localKey, salt: local.salt };
  }

  const { key, salt } = createKey(passphrase);
  await remoteSetup(key, salt);
  return { key, salt };
}

export async function ensureUserRecord(
  config: SyncConfig,
  activeBackend: SyncBackend,
  sessionTokens: SessionTokens,
  key: Buffer,
): Promise<string | undefined> {
  const record = await activeBackend.getUserRecord(config.userId, sessionTokens);
  if (!record) {
    await activeBackend.createUserRecord(
      config.userId,
      sessionTokens,
      userRecord(key, config.salt),
    );
    return undefined;
  }
  if (!verifierMatches(record, key)) {
    throw new Error(
      "This machine's sync passphrase does not match the account. Run `npx fixmind login` again with your sync passphrase.",
    );
  }
  return record.keyId;
}
