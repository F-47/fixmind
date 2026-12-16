import type { SyncedLessonStore } from "../storage/index.js";
import type { SyncBackend } from "./backend.js";
import { readSyncConfig } from "./config.js";
import { createSyncEngine } from "./engine.js";
import type { SyncEngine } from "./engine-types.js";
import { withTimeout } from "./transfer.js";

const AUTO_PUSH_DEBOUNCE_MS = 2_000;

class SyncCheckError extends Error {}

async function readyEngine(
  store: SyncedLessonStore,
  backend?: SyncBackend,
): Promise<SyncEngine | undefined> {
  const config = readSyncConfig();
  if (config?.entitled !== true) return undefined;
  const engine = createSyncEngine(store, backend);
  const status = await engine.status();
  if (status.checkError) throw new SyncCheckError(status.checkError);
  return status.syncEnabled ? engine : undefined;
}

function autoSyncWarning(action: "push" | "pull", error: unknown): string {
  const message = error instanceof Error ? error.message : String(error);
  if (error instanceof SyncCheckError) {
    return `fixmind: auto-sync ${action} skipped, the sync service could not be checked: ${message}`;
  }
  return action === "push"
    ? `fixmind: auto-sync push failed (will retry on the next save or \`npx fixmind sync push\`): ${message}`
    : `fixmind: auto-sync pull failed (run \`npx fixmind sync pull\` manually): ${message}`;
}

export async function autoPushAfterSave(
  store: SyncedLessonStore,
  backend?: SyncBackend,
): Promise<void> {
  try {
    await withTimeout(readyEngine(store, backend).then((engine) => engine?.push()));
  } catch (error) {
    console.error(autoSyncWarning("push", error));
  }
}

export async function autoPullOnStart(
  store: SyncedLessonStore,
  backend?: SyncBackend,
): Promise<void> {
  try {
    await withTimeout(readyEngine(store, backend).then((engine) => engine?.pull()));
  } catch (error) {
    console.error(autoSyncWarning("pull", error));
  }
}

function isEntitledInSyncConfig(): boolean {
  try {
    return readSyncConfig()?.entitled === true;
  } catch (error) {
    console.error(
      `fixmind: auto-sync push skipped, the sync config could not be read: ${error instanceof Error ? error.message : String(error)}`,
    );
    return false;
  }
}

export interface AutoPushHandle {
  flushed: Promise<void>;
}

let autoPushTimer: NodeJS.Timeout | undefined;
let autoPushChain: Promise<void> = Promise.resolve();
let scheduledFlush: Promise<void> = Promise.resolve();

export function scheduleAutoPush(
  store: SyncedLessonStore,
  options: { backend?: SyncBackend; debounceMs?: number } = {},
): AutoPushHandle {
  if (!isEntitledInSyncConfig()) return { flushed: Promise.resolve() };

  if (autoPushTimer === undefined) {
    const debounceMs = options.debounceMs ?? AUTO_PUSH_DEBOUNCE_MS;
    let resolveScheduled: () => void;
    scheduledFlush = new Promise<void>((resolve) => {
      resolveScheduled = resolve;
    });
    autoPushTimer = setTimeout(() => {
      autoPushTimer = undefined;
      autoPushChain = autoPushChain
        .then(() => autoPushAfterSave(store, options.backend))
        .catch((error: unknown) => {
          console.error(
            `fixmind: background auto-push failed unexpectedly: ${error instanceof Error ? error.message : String(error)}`,
          );
        })
        .then(() => resolveScheduled());
    }, debounceMs);
    autoPushTimer.unref();
  }
  return { flushed: scheduledFlush };
}
