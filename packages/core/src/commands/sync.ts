import { createLessonStore, initializeDataDirectory } from "../storage/index.js";
import { createSyncEngine } from "../sync/index.js";
import type { CommandDefinition } from "./registry.js";
import { changeSyncPassphrase, resetSync } from "./sync-key.js";

export const syncCommand: CommandDefinition = {
  names: ["sync"],
  usage: [
    "  fixmind sync push",
    "  fixmind sync pull",
    "  fixmind sync status",
    "  fixmind sync change-passphrase",
    "  fixmind sync reset [--yes | -y]",
  ],
  kind: "standalone",
  run: ({ options, positionals }) => runSync(positionals[0], options),
};

const SUBCOMMANDS = ["push", "pull", "status", "change-passphrase", "reset"];

async function runSync(
  sub: string | undefined,
  options: Record<string, string | boolean>,
): Promise<void> {
  if (!sub || !SUBCOMMANDS.includes(sub)) {
    throw new Error(`Usage: fixmind sync <${SUBCOMMANDS.join("|")}>`);
  }

  initializeDataDirectory();
  const store = createLessonStore();
  try {
    const engine = createSyncEngine(store);

    if (sub === "status") {
      await printSyncStatus(engine);
      return;
    }

    if (sub === "push") {
      await pushSync(engine);
      return;
    }

    if (sub === "pull") {
      await pullSync(engine);
      return;
    }

    if (sub === "change-passphrase") {
      await changeSyncPassphrase(engine, options);
      return;
    }

    await resetSync(engine, store, options);
  } finally {
    store.close();
  }
}

async function printSyncStatus(engine: ReturnType<typeof createSyncEngine>): Promise<void> {
  const status = await engine.status();
  if (!status.loggedIn) {
    console.log(
      status.needsReauth
        ? "Sync session expired. Run `npx fixmind login` again."
        : "Not logged in. Run `npx fixmind login`.",
    );
    return;
  }
  if (!status.syncEnabled) {
    console.log(`Signed in as ${status.email}. Sync is not active on this account.`);
  } else {
    console.log(`Logged in as ${status.email}.`);
    console.log("Encrypted sync is on.");
  }
  console.log(`Last push: ${status.lastPushedAt ?? "never"}`);
  console.log(`Last pull: ${status.lastPulledAt ?? "never"}`);
  if (status.health.reason) console.log(`Issue: ${status.health.reason}`);
}

async function pushSync(engine: ReturnType<typeof createSyncEngine>): Promise<void> {
  const result = await engine.push();
  console.log(`Pushed ${result.pushed} lesson(s).`);
}

async function pullSync(engine: ReturnType<typeof createSyncEngine>): Promise<void> {
  const result = await engine.pull();
  console.log(`Pulled ${result.pulled} change(s), applied ${result.applied} update(s) locally.`);
  if (result.skipped > 0) {
    console.warn(
      `Skipped ${result.skipped} synced change(s) that could not be verified or read. This can include older deletions without a protected timestamp. Update Fixmind on every device and check the affected lessons.`,
    );
  }
}
