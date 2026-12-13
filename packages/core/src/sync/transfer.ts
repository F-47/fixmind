import { decrypt, encrypt } from "../crypto.js";
import { type LessonStore, toSyncPayload } from "../storage/index.js";
import type { Lesson } from "../types.js";
import type { SessionTokens, SyncBackend, SyncRow } from "./backend.js";
import { type SyncConfig, writeSyncConfig } from "./config.js";
import { EPOCH, instant, isSyncedLesson } from "./payload.js";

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

function pendingLessons(store: LessonStore, config: SyncConfig): Lesson[] {
  const remoteSnapshots = config.remoteSnapshots ?? {};
  return store
    .updatedSince(config.lastPushedAt ?? EPOCH)
    .filter((lesson) => remoteSnapshots[lesson.id] !== lesson.updatedAt);
}

export function pendingPushCount(store: LessonStore, config: SyncConfig): number {
  return pendingLessons(store, config).length + store.tombstones().length;
}

export async function pushPendingLessons(
  store: LessonStore,
  config: SyncConfig,
  activeBackend: SyncBackend,
  session: SessionTokens,
  key: Buffer,
): Promise<number> {
  const lessons = pendingLessons(store, config);
  const tombstones = store.tombstones();
  if (lessons.length === 0 && tombstones.length === 0) return 0;

  const lessonRows: SyncRow[] = lessons.map((lesson) => {
    const { ciphertext, iv } = encrypt(JSON.stringify(toSyncPayload(lesson)), key);
    return { lessonId: lesson.id, ciphertext, iv, updatedAt: lesson.updatedAt, deleted: false };
  });
  const tombstoneRows: SyncRow[] = tombstones.map((tombstone) => {
    const payload = JSON.stringify({ id: tombstone.lessonId, deleted: true });
    const { ciphertext, iv } = encrypt(payload, key);
    return {
      lessonId: tombstone.lessonId,
      ciphertext,
      iv,
      updatedAt: tombstone.deletedAt,
      deleted: true,
    };
  });
  await activeBackend.upsertLessons(config.userId, session, [...lessonRows, ...tombstoneRows]);
  store.clearTombstones(tombstones);

  const newest = lessons.reduce(
    // biome-ignore lint/complexity/useMathMinMax: updatedAt is an ISO string compared lexically; Math.max would coerce it to NaN.
    (max, lesson) => (lesson.updatedAt > max ? lesson.updatedAt : max),
    config.lastPushedAt ?? EPOCH,
  );
  const nextSnapshots = { ...(config.remoteSnapshots ?? {}) };
  for (const lesson of lessons) delete nextSnapshots[lesson.id];
  for (const tombstone of tombstones) delete nextSnapshots[tombstone.lessonId];
  writeSyncConfig({
    ...config,
    lastPushedAt: newest,
    remoteSnapshots: nextSnapshots,
  });
  return lessons.length + tombstones.length;
}

export interface PulledRows {
  applied: number;
  skipped: number;
  newest: string;
  remoteSnapshots: Record<string, string>;
}

export function applyPulledRows(
  store: LessonStore,
  config: SyncConfig,
  rows: SyncRow[],
  key: Buffer,
): PulledRows {
  let applied = 0;
  let skipped = 0;
  let newest = config.lastPulledAt ?? EPOCH;
  const remoteSnapshots = { ...(config.remoteSnapshots ?? {}) };
  const tombstones = new Map(store.tombstones().map((t) => [t.lessonId, t]));
  for (const row of rows) {
    if (instant(row.updatedAt) > instant(newest)) newest = row.updatedAt;
    if (row.deleted) {
      const local = store.get(row.lessonId);
      if (local && instant(local.updatedAt) > instant(row.updatedAt)) continue;
      store.deleteFromRemote(row.lessonId);
      delete remoteSnapshots[row.lessonId];
      if (local) applied += 1;
      continue;
    }
    const lesson: unknown = JSON.parse(decrypt({ iv: row.iv, ciphertext: row.ciphertext }, key));
    if (!isSyncedLesson(lesson)) {
      skipped += 1;
      continue;
    }
    const local = store.get(lesson.id);
    const tombstone = tombstones.get(lesson.id);
    if (!local && tombstone) {
      if (instant(tombstone.deletedAt) >= instant(lesson.updatedAt)) continue;
      store.clearTombstones([tombstone]);
    }
    if (!local || lesson.updatedAt > local.updatedAt) {
      store.upsertFromRemote(lesson);
      applied += 1;
      remoteSnapshots[lesson.id] = lesson.updatedAt;
    }
  }
  return { applied, skipped, newest, remoteSnapshots };
}
