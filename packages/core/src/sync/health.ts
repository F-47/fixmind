import { isAuthErrorMessage } from "./account.js";

export type SyncHealthState =
  | "local_only"
  | "needs_reauth"
  | "unavailable"
  | "unsynced_changes"
  | "up_to_date";

export interface SyncHealth {
  state: SyncHealthState;
  reason?: string;
  nextAction: string;
}

export interface SyncHealthInput {
  loggedIn: boolean;
  syncEnabled: boolean;
  needsReauth?: boolean;
  pendingPushCount: number;
  lastSyncError?: string;
  checkError?: string;
}

const NEXT_ACTION: Record<SyncHealthState, string> = {
  local_only:
    "Continue in local-only mode, or reconnect this device when you want encrypted sync available in the dashboard.",
  needs_reauth:
    "Reconnect this device to restore encrypted sync, then use Retry status here to confirm the session is healthy again.",
  unavailable:
    "Use Retry status to check this device again after your account or connection issue is resolved.",
  unsynced_changes:
    "Use Sync now to upload the pending local lesson changes and then pull back the latest remote state.",
  up_to_date:
    "No action needed right now. This device is connected and the lesson store looks current.",
};

export function describeSyncError(message: string): string {
  if (/Incorrect passphrase/i.test(message))
    return "Another device used a different passphrase. Reconnect with the same sync passphrase.";
  if (/active Pro or Team plan/i.test(message))
    return "This account does not currently have sync access.";
  if (/timed out/i.test(message)) return "The sync request timed out before the server responded.";
  if (isAuthErrorMessage(message))
    return "This device needs a fresh login before it can sync again.";
  return message;
}

function healthState(input: SyncHealthInput): SyncHealthState {
  if (input.needsReauth) return "needs_reauth";
  if (!input.loggedIn) return "local_only";
  if (!input.syncEnabled) return "unavailable";
  if (input.pendingPushCount > 0) return "unsynced_changes";
  return "up_to_date";
}

export function syncHealth(input: SyncHealthInput): SyncHealth {
  const state = healthState(input);
  const problem = input.checkError ?? input.lastSyncError;
  return {
    state,
    reason: problem ? describeSyncError(problem) : undefined,
    nextAction: NEXT_ACTION[state],
  };
}
