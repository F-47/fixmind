import { randomUUID } from "node:crypto";
import { decrypt, encrypt } from "../crypto.js";
import type { Lesson } from "../types.js";
import { type AccountKey, createKey, findSavedKey, userRecord } from "./account.js";
import type { SyncBackend, SyncRow } from "./backend.js";
import type { SyncConfig } from "./config.js";
import type { KeyChangeResult } from "./engine-types.js";
import { EPOCH } from "./reconcile.js";
import type { SessionTokens } from "./session.js";
import { encryptLessons } from "./transfer.js";

interface KeyRequest {
  activeBackend: SyncBackend;
  userId: string;
  session: SessionTokens;
  passphrase: string;
}

type ReplacedKey = KeyChangeResult & { accountKey: AccountKey };

export async function changeKey(
  request: KeyRequest,
  savedConfig: SyncConfig | undefined,
): Promise<ReplacedKey> {
  const { activeBackend, userId, session } = request;
  const saved = await findSavedKey({
    activeBackend,
    userId,
    sessionTokens: session,
    entitled: true,
    savedConfig,
  });
  if (!saved) {
    throw new Error(
      "This device is not connected to this account's sync, so it cannot re-encrypt your lessons. Run this command on a connected device, or run `npx fixmind sync reset` if no device is connected.",
    );
  }

  return replaceAccountKey(request, async (newKey) => {
    const remoteRows = await activeBackend.fetchLessonsSince(userId, session, EPOCH);
    const rows = remoteRows.flatMap((row) => reencrypt(row, saved.key, newKey) ?? []);
    return { rows, unreadable: remoteRows.length - rows.length };
  });
}

export async function resetKey(request: KeyRequest, lessons: Lesson[]): Promise<ReplacedKey> {
  return replaceAccountKey(request, async (newKey) => ({
    rows: encryptLessons(lessons, newKey),
    unreadable: 0,
  }));
}

async function replaceAccountKey(
  { activeBackend, userId, session, passphrase }: KeyRequest,
  prepareRows: (newKey: Buffer) => Promise<{ rows: SyncRow[]; unreadable: number }>,
): Promise<ReplacedKey> {
  const { key, salt } = createKey(passphrase);
  const keyId = randomUUID();
  const current = await activeBackend.getUserRecord(userId, session);
  if (!current?.keyId) {
    throw new Error("Sync is not set up for this account yet. Run `npx fixmind login` first.");
  }

  const seenSyncedAt = await activeBackend.latestSyncedAt(userId, session);
  const { rows, unreadable } = await prepareRows(key);
  await activeBackend.discardStagedLessons(session);
  try {
    await activeBackend.stageLessons(userId, session, rows, keyId);
    await activeBackend.replaceUserRecord(session, {
      currentKeyId: current.keyId,
      record: { ...userRecord(key, salt), keyId },
      lessonCount: rows.length,
      seenSyncedAt,
    });
  } catch (error) {
    // The server may have switched keys even though its reply was lost.
    const latest = await activeBackend.getUserRecord(userId, session).catch(() => undefined);
    if (latest?.keyId !== keyId) {
      await succeeds(activeBackend.discardStagedLessons(session));
      throw error;
    }
  }

  const otherDevicesSignedOut = await succeeds(activeBackend.signOutOtherDevices(session));
  return {
    accountKey: { key, salt, keyId },
    uploaded: rows.length,
    unreadable,
    otherDevicesSignedOut,
  };
}

function reencrypt(row: SyncRow, oldKey: Buffer, newKey: Buffer): SyncRow | undefined {
  try {
    const { lessonId, updatedAt, deleted } = row;
    return { lessonId, updatedAt, deleted, ...encrypt(decrypt(row, oldKey), newKey) };
  } catch {
    return undefined;
  }
}

async function succeeds(action: Promise<void>): Promise<boolean> {
  try {
    await action;
    return true;
  } catch {
    return false;
  }
}
