import type { SupabaseClient } from "@supabase/supabase-js";
import type { PulledSyncRow, SyncRow } from "./backend.js";

// One large upsert exceeds the server's statement timeout.
const MAX_BATCH_ROWS = 20;
const MAX_BATCH_CHARACTERS = 500_000;

export function toRemoteRow(userId: string, row: SyncRow, keyId: string | undefined) {
  return {
    user_id: userId,
    lesson_id: row.lessonId,
    ciphertext: row.ciphertext,
    iv: row.iv,
    updated_at: row.updatedAt,
    deleted: row.deleted === true,
    ...(keyId && { key_id: keyId }),
  };
}

export function uploadBatches(rows: SyncRow[]): SyncRow[][] {
  const batches: SyncRow[][] = [];
  let characters = 0;
  for (const row of rows) {
    const current = batches.at(-1);
    const fits =
      current !== undefined &&
      current.length < MAX_BATCH_ROWS &&
      characters + row.ciphertext.length <= MAX_BATCH_CHARACTERS;
    if (fits) {
      current.push(row);
      characters += row.ciphertext.length;
    } else {
      batches.push([row]);
      characters = row.ciphertext.length;
    }
  }
  return batches;
}

export interface RemoteVersion {
  lesson_id: string;
  updated_at: string;
  deleted: boolean | null;
  synced_at: string;
}

export async function fetchVersionsSince(
  supabase: SupabaseClient,
  userId: string,
  since: string,
): Promise<RemoteVersion[]> {
  const versions: RemoteVersion[] = [];
  let position = `synced_at.gt."${since}"`;
  for (;;) {
    const { data, error } = await supabase
      .from("lessons_sync")
      .select("lesson_id, updated_at, deleted, synced_at")
      .eq("user_id", userId)
      .or(position)
      .order("synced_at", { ascending: true })
      .order("lesson_id", { ascending: true })
      .returns<RemoteVersion[]>();
    if (error) throw new Error(`Pull failed: ${error.message}`);
    const last = data.at(-1);
    if (!last) return versions;
    versions.push(...data);
    position = `synced_at.gt."${last.synced_at}",and(synced_at.eq."${last.synced_at}",lesson_id.gt."${last.lesson_id}")`;
  }
}

export function toPulledRow(
  row: Omit<RemoteVersion, "synced_at"> & { ciphertext: string; iv: string },
  syncedAt: string,
): PulledSyncRow {
  return {
    lessonId: row.lesson_id,
    ciphertext: row.ciphertext,
    iv: row.iv,
    updatedAt: row.updated_at,
    deleted: row.deleted === true,
    syncedAt,
  };
}
