import { stdin, stdout } from "node:process";
import { confirm, log, password } from "@clack/prompts";
import { common, greenText, intro, optionString, unwrap } from "../cli-utils.js";
import { MIN_PASSPHRASE_LENGTH } from "../crypto.js";
import type { LessonStore } from "../storage/index.js";
import type { KeyChangeResult, SyncEngine } from "../sync/index.js";
import {
  readEmailAndPassword,
  resolveSupabaseCredentials,
  signInWithGithub,
  usesPasswordLogin,
  withSyncSpinner,
} from "./sign-in.js";

type Options = Record<string, string | boolean>;

export async function changeSyncPassphrase(engine: SyncEngine, options: Options): Promise<void> {
  const interactive = Boolean(stdin.isTTY && stdout.isTTY);
  if (interactive) intro("Change sync passphrase", common);
  const request = await readRequest(engine, options, interactive);
  const result = await withSyncSpinner(interactive, "Encrypting your lessons again...", () =>
    engine.changePassphrase(request),
  );
  console.log(greenText(`Passphrase changed. ${result.uploaded} synced item(s) encrypted again.`));
  if (result.unreadable > 0) {
    console.warn(
      `${result.unreadable} synced item(s) could not be read with your old key and were removed from the server.`,
    );
  }
  printNextSteps(result);
}

export async function resetSync(
  engine: SyncEngine,
  store: LessonStore,
  options: Options,
): Promise<void> {
  const interactive = Boolean(stdin.isTTY && stdout.isTTY);
  if (interactive) intro("Reset sync", common);
  const lessonCount = store.list(Number.MAX_SAFE_INTEGER).length;
  if (!(await confirmReset(lessonCount, options, interactive))) {
    console.log("Cancelled. Nothing was changed.");
    return;
  }

  const request = await readRequest(engine, options, interactive);
  const result = await withSyncSpinner(interactive, "Uploading this device's lessons...", () =>
    engine.resetSync(request),
  );
  console.log(greenText(`Sync reset. ${result.uploaded} lesson(s) uploaded from this device.`));
  printNextSteps(result);
}

async function confirmReset(
  lessonCount: number,
  options: Options,
  interactive: boolean,
): Promise<boolean> {
  if (options.yes) return true;
  if (!interactive) {
    throw new Error(
      "Refusing to reset sync without confirmation. Re-run with --yes: fixmind sync reset --yes",
    );
  }
  log.message(
    `This replaces everything on the sync server with the ${lessonCount} lesson(s) on this device.\n` +
      "Lessons that exist only on the server are lost. Lessons on your other devices stay there and upload again when you log in.\n" +
      "If any device still syncs, run `npx fixmind sync change-passphrase` there instead. It keeps everything.",
    common,
  );
  return unwrap(
    await confirm({ message: "Replace the server copy?", initialValue: false, ...common }),
  );
}

async function readRequest(engine: SyncEngine, options: Options, interactive: boolean) {
  const passphrase = await readNewPassphrase(options, interactive);
  const credentials = resolveSupabaseCredentials(options);
  if (!usesPasswordLogin(options)) {
    return { ...(await signInWithGithub(engine, credentials, interactive)), passphrase };
  }
  const account = await readEmailAndPassword(options, interactive);
  const session = await engine.signInWithPassword({ ...credentials, ...account });
  return { ...credentials, ...session, passphrase };
}

async function readNewPassphrase(options: Options, interactive: boolean): Promise<string> {
  const fixedPassphrase = optionString(options.passphrase);
  if (fixedPassphrase) return fixedPassphrase;
  if (!interactive) throw new Error("--passphrase is required outside an interactive terminal.");

  for (;;) {
    const passphrase = unwrap(
      await password({
        message: `New sync passphrase (at least ${MIN_PASSPHRASE_LENGTH} characters; save it in a password manager)`,
        validate: (value) =>
          [...(value ?? "")].length < MIN_PASSPHRASE_LENGTH
            ? `Use at least ${MIN_PASSPHRASE_LENGTH} characters.`
            : undefined,
        ...common,
      }),
    );
    const repeated = unwrap(await password({ message: "Repeat the new passphrase", ...common }));
    if (passphrase === repeated) return passphrase;
    log.message("The two passphrases did not match. Try again.", common);
  }
}

function printNextSteps({ otherDevicesSignedOut }: KeyChangeResult): void {
  console.log(
    "On each of your other devices, run `npx fixmind login` and enter the new passphrase.",
  );
  if (!otherDevicesSignedOut) {
    console.warn(
      "Your other devices could not be signed out just now. They still cannot sync without the new passphrase.",
    );
  }
}
