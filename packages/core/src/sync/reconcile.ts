export const EPOCH = "1970-01-01T00:00:00.000Z";

// synced_at is stamped when a row is written, before its transaction commits, so a slow
// upsert can become visible after newer rows were pulled; re-reading a short overlap catches it.
const PULL_OVERLAP_MS = 60_000;

function instant(timestamp: string): number {
  return Date.parse(timestamp);
}

export function isLater(timestamp: string, than: string): boolean {
  return instant(timestamp) > instant(than);
}

export function isSameVersion(localUpdatedAt: string | undefined, updatedAt: string): boolean {
  return localUpdatedAt !== undefined && instant(localUpdatedAt) === instant(updatedAt);
}

export function latest(current: string, candidate: string): string {
  return isLater(candidate, current) ? candidate : current;
}

export function pullStart(cursor: string | undefined): string {
  if (!cursor) return EPOCH;
  return new Date(Math.max(0, instant(cursor) - PULL_OVERLAP_MS)).toISOString();
}

export function remoteDeleteWins(localUpdatedAt: string | undefined, deletedAt: string): boolean {
  return localUpdatedAt === undefined || !isLater(localUpdatedAt, deletedAt);
}

export function remoteEditWins(
  remoteUpdatedAt: string,
  local: { updatedAt?: string; tombstoneDeletedAt?: string },
): boolean {
  if (local.updatedAt !== undefined) return isLater(remoteUpdatedAt, local.updatedAt);
  if (local.tombstoneDeletedAt !== undefined)
    return isLater(remoteUpdatedAt, local.tombstoneDeletedAt);
  return true;
}
