import { decrypt, encrypt } from "../crypto.js";
import { hasLessonShape, type SyncedLessonStore, toSyncPayload } from "../storage/index.js";
import type { Lesson } from "../types.js";
import { isRecord } from "../utils.js";
import type { PulledSyncRow, SyncBackend, SyncRow } from "./backend.js";
import type { SyncConfig } from "./config.js";
import { EPOCH, isSameVersion, latest, remoteDeleteWins, remoteEditWins } from "./reconcile.js";
import type { SessionTokens } from "./session.js";

const AUTO_SYNC_TIMEOUT_MS = 10_000;

export async function withTimeout<T>(promise: Promise<T>): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error("timed out")), AUTO_SYNC_TIMEOUT_MS);
  });
  try {
    return await Promise.race([promise, timeout]);
  } finally {
    clearTimeout(timer);
  }
}

function pendingLessons(store: SyncedLessonStore, config: SyncConfig): Lesson[] {
  const remoteSnapshots = config.remoteSnapshots ?? {};
  return store
    .updatedSince(config.lastPushedAt ?? EPOCH)
    .filter((lesson) => remoteSnapshots[lesson.id] !== lesson.updatedAt);
}

export function pendingPushCount(store: SyncedLessonStore, config: SyncConfig): number {
  return pendingLessons(store, config).length + store.tombstones().length;
}

export function encryptLessons(lessons: Lesson[], key: Buffer): SyncRow[] {
  return lessons.map((lesson) => {
    const { ciphertext, iv } = encrypt(JSON.stringify(toSyncPayload(lesson)), key);
    return { lessonId: lesson.id, ciphertext, iv, updatedAt: lesson.updatedAt, deleted: false };
  });
}

export interface PushResult {
  pushed: number;
  progress: Pick<SyncConfig, "lastPushedAt" | "remoteSnapshots">;
}

export async function pushPendingLessons(
  store: SyncedLessonStore,
  config: SyncConfig,
  activeBackend: SyncBackend,
  session: SessionTokens,
  key: Buffer,
): Promise<PushResult> {
  const lessons = pendingLessons(store, config);
  const tombstones = store.tombstones();
  if (lessons.length === 0 && tombstones.length === 0) {
    return { pushed: 0, progress: {} };
  }

  const lessonRows = encryptLessons(lessons, key);
  const tombstoneRows: SyncRow[] = tombstones.map((tombstone) => {
    const payload = JSON.stringify({
      id: tombstone.lessonId,
      deleted: true,
      deletedAt: tombstone.deletedAt,
    });
    const { ciphertext, iv } = encrypt(payload, key);
    return {
      lessonId: tombstone.lessonId,
      ciphertext,
      iv,
      updatedAt: tombstone.deletedAt,
      deleted: true,
    };
  });
  await activeBackend.upsertLessons(
    config.userId,
    session,
    [...lessonRows, ...tombstoneRows],
    config.keyId,
  );
  store.clearTombstones(tombstones);

  const newest = lessons.reduce(
    (max, lesson) => latest(max, lesson.updatedAt),
    config.lastPushedAt ?? EPOCH,
  );
  const nextSnapshots = { ...(config.remoteSnapshots ?? {}) };
  for (const lesson of lessons) delete nextSnapshots[lesson.id];
  for (const tombstone of tombstones) delete nextSnapshots[tombstone.lessonId];
  return {
    pushed: lessons.length + tombstones.length,
    progress: { lastPushedAt: newest, remoteSnapshots: nextSnapshots },
  };
}

export interface PulledRows {
  applied: number;
  skipped: number;
  newest: string;
  remoteSnapshots: Record<string, string>;
}

function decryptRow(row: SyncRow, key: Buffer): unknown {
  try {
    return JSON.parse(decrypt({ iv: row.iv, ciphertext: row.ciphertext }, key));
  } catch {
    return undefined;
  }
}

function verifiedDeletedAt(row: SyncRow, key: Buffer): string | undefined {
  const marker = decryptRow(row, key);
  if (!isRecord(marker) || marker.deleted !== true || marker.id !== row.lessonId) return undefined;
  return typeof marker.deletedAt === "string" ? marker.deletedAt : undefined;
}

export function applyPulledRows(
  store: SyncedLessonStore,
  config: SyncConfig,
  rows: PulledSyncRow[],
  key: Buffer,
): PulledRows {
  let applied = 0;
  let skipped = 0;
  let newest = config.lastPulledAt ?? EPOCH;
  const remoteSnapshots = { ...(config.remoteSnapshots ?? {}) };
  const tombstones = new Map(store.tombstones().map((t) => [t.lessonId, t]));
  for (const row of rows) {
    newest = latest(newest, row.syncedAt);
    if (row.deleted) {
      const local = store.get(row.lessonId);
      const deletedAt = verifiedDeletedAt(row, key);
      if (!deletedAt) {
        if (local) skipped += 1;
        continue;
      }
      if (!remoteDeleteWins(local?.updatedAt, deletedAt)) continue;
      store.deleteFromRemote(row.lessonId);
      delete remoteSnapshots[row.lessonId];
      if (local) applied += 1;
      continue;
    }
    const current = store.get(row.lessonId);
    if (current && isSameVersion(current.updatedAt, row.updatedAt)) {
      remoteSnapshots[current.id] = current.updatedAt;
      continue;
    }
    const lesson = decryptRow(row, key);
    if (!hasLessonShape(lesson)) {
      skipped += 1;
      continue;
    }
    const local = store.get(lesson.id);
    const tombstone = tombstones.get(lesson.id);
    const wins = remoteEditWins(lesson.updatedAt, {
      updatedAt: local?.updatedAt,
      tombstoneDeletedAt: tombstone?.deletedAt,
    });
    if (!wins) continue;
    if (!local && tombstone) store.clearTombstones([tombstone]);
    store.upsertFromRemote(lesson);
    applied += 1;
    remoteSnapshots[lesson.id] = lesson.updatedAt;
  }
  return { applied, skipped, newest, remoteSnapshots };
}
