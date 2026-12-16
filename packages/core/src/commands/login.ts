import { stdin, stdout } from "node:process";
import { log, password } from "@clack/prompts";
import { common, greenText, intro, optionString, unwrap } from "../cli-utils.js";
import { createLessonStore, initializeDataDirectory } from "../storage/index.js";
import { createSyncEngine, PRICING_URL, type SyncEngine } from "../sync/index.js";
import type { CommandDefinition } from "./registry.js";
import {
  readEmailAndPassword,
  resolveSupabaseCredentials,
  type SupabaseCredentials,
  signInWithGithub,
  usesPasswordLogin,
  withSyncSpinner,
} from "./sign-in.js";

export const loginCommand: CommandDefinition = {
  names: ["login"],
  usage: [
    "  fixmind login [--url <supabase-url> --key <anon-key> --passphrase ...]  (opens browser for GitHub sign in)",
    "  fixmind login --password-login --email ... --password ... --passphrase ...  (email/password instead)",
  ],
  kind: "standalone",
  run: ({ options }) => runLogin(options),
};

export const logoutCommand: CommandDefinition = {
  names: ["logout"],
  usage: ["  fixmind logout"],
  kind: "standalone",
  run: () => runLogout(),
};

const CONNECTING = "Connecting sync. A first upload can take a few minutes...";

async function runLogin(options: Record<string, string | boolean>): Promise<void> {
  initializeDataDirectory();
  const store = createLessonStore();
  const interactive = stdin.isTTY && stdout.isTTY;
  try {
    const engine = createSyncEngine(store);
    const credentials = resolveSupabaseCredentials(options);

    if (interactive) intro("Fixmind login", common);

    const result = await performLogin(
      { engine, credentials, interactive, fixedPassphrase: optionString(options.passphrase) },
      options,
    );

    const message = result.entitled
      ? greenText(`Logged in as ${result.email}. Sync is active.`)
      : `Signed in as ${result.email}. An active Pro or Team plan is required to enable sync. ` +
        `Subscribe at ${PRICING_URL} to start syncing, then run \`npx fixmind sync push\`.`;

    console.log(message);
  } finally {
    store.close();
  }
}

async function promptPassphrase(interactive: boolean): Promise<string> {
  if (!interactive) {
    throw new Error("--passphrase is required outside an interactive terminal.");
  }

  while (true) {
    const value = unwrap(
      await password({
        message:
          "Sync encryption passphrase (encrypts lessons before they sync; at least 12 characters for a new account; use the same one on every machine)",
        ...common,
      }),
    );
    if (value.trim()) return value;
    log.message("Passphrase cannot be empty. Try again.", common);
  }
}

function isIncorrectPassphraseError(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error);
  return /Incorrect passphrase for this sync account/i.test(message);
}

interface LoginContext {
  engine: SyncEngine;
  credentials: SupabaseCredentials;
  interactive: boolean;
  fixedPassphrase: string | undefined;
}

type LoginResult = Awaited<ReturnType<LoginContext["engine"]["login"]>>;

async function performLogin(
  context: LoginContext,
  options: Record<string, string | boolean>,
): Promise<LoginResult> {
  if (usesPasswordLogin(options)) {
    return loginWithPassword(context, options);
  }

  const { engine, credentials, interactive, fixedPassphrase } = context;
  const account = await signInWithGithub(engine, credentials, interactive);

  if (!fixedPassphrase) {
    const resumed = await withSyncSpinner(interactive, CONNECTING, () =>
      engine.resumeGithubLogin(account),
    );
    if (resumed) {
      console.log("Using the encryption key saved on this device.");
      return resumed;
    }
  }

  return retryIncorrectPassphrase(interactive, fixedPassphrase, async (passphrase) =>
    withSyncSpinner(interactive, CONNECTING, () =>
      engine.completeGithubLogin({ ...account, passphrase }),
    ),
  );
}

async function loginWithPassword(
  { engine, credentials, interactive, fixedPassphrase }: LoginContext,
  options: Record<string, string | boolean>,
): Promise<LoginResult> {
  const account = await readEmailAndPassword(options, interactive);
  return retryIncorrectPassphrase(interactive, fixedPassphrase, async (passphrase) => {
    return engine.login({
      ...credentials,
      ...account,
      passphrase,
    });
  });
}

async function runLogout(): Promise<void> {
  initializeDataDirectory();
  const store = createLessonStore();
  try {
    const engine = createSyncEngine(store);
    const { revoked } = await engine.logout();
    console.log(
      revoked
        ? "Logged out."
        : "Logged out on this device. The server session couldn't be ended now; it expires on its own.",
    );
  } finally {
    store.close();
  }
}

async function retryIncorrectPassphrase<T>(
  interactive: boolean,
  fixedPassphrase: string | undefined,
  action: (passphrase: string) => Promise<T>,
): Promise<T> {
  for (;;) {
    const passphrase = fixedPassphrase ?? (await promptPassphrase(interactive));
    try {
      return await action(passphrase);
    } catch (error) {
      if (interactive && isIncorrectPassphraseError(error) && !fixedPassphrase) {
        log.message("That passphrase did not match this sync account. Try again.", common);
        continue;
      }
      throw error;
    }
  }
}
