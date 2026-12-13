import { stdin, stdout } from "node:process";
import { log, password } from "@clack/prompts";
import {
  common,
  greenText,
  intro,
  optionString,
  startSpinner,
  terminalLink,
  text,
  unwrap,
} from "../cli-utils.js";
import { createLessonStore, initializeDataDirectory } from "../storage/index.js";
import { createSyncEngine, PRICING_URL } from "../sync/index.js";
import type { CommandDefinition } from "./registry.js";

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

const DEFAULT_SUPABASE_URL = "https://jpczzgekindvuivnwjuw.supabase.co";
const DEFAULT_SUPABASE_ANON_KEY =
  "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImpwY3p6Z2VraW5kdnVpdm53anV3Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODIwNzEyMjEsImV4cCI6MjA5NzY0NzIyMX0.qG-9H5BZi3sKHVQrzL3iI9ALmJgoTizLCU4Bxzpw0Bo";

async function runLogin(options: Record<string, string | boolean>): Promise<void> {
  initializeDataDirectory();
  const store = createLessonStore();
  const interactive = stdin.isTTY && stdout.isTTY;
  try {
    const engine = createSyncEngine(store);
    const { supabaseUrl, supabaseAnonKey } = resolveSupabaseCredentials(options);

    if (interactive) intro("Fixmind login", common);

    const result = await performLogin(engine, options, interactive, supabaseUrl, supabaseAnonKey);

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

function resolveSupabaseCredentials(options: Record<string, string | boolean>): {
  supabaseUrl: string;
  supabaseAnonKey: string;
} {
  return {
    supabaseUrl:
      optionString(options.url) ?? process.env.FIXMIND_SUPABASE_URL ?? DEFAULT_SUPABASE_URL,
    supabaseAnonKey:
      optionString(options.key) ??
      process.env.FIXMIND_SUPABASE_ANON_KEY ??
      DEFAULT_SUPABASE_ANON_KEY,
  };
}

async function performLogin(
  engine: ReturnType<typeof createSyncEngine>,
  options: Record<string, string | boolean>,
  interactive: boolean,
  supabaseUrl: string,
  supabaseAnonKey: string,
): Promise<{
  email: string;
  entitled: boolean;
  session: { accessToken: string; refreshToken: string };
}> {
  const usePasswordLogin = Boolean(optionString(options.email) || options["password-login"]);
  const fixedPassphrase = optionString(options.passphrase);
  if (usePasswordLogin) {
    return loginWithPassword(
      engine,
      options,
      interactive,
      supabaseUrl,
      supabaseAnonKey,
      fixedPassphrase,
    );
  }
  return interactive
    ? loginWithGithubInteractive(engine, supabaseUrl, supabaseAnonKey, fixedPassphrase)
    : loginWithGithubNonInteractive(engine, supabaseUrl, supabaseAnonKey, fixedPassphrase);
}

async function loginWithPassword(
  engine: ReturnType<typeof createSyncEngine>,
  options: Record<string, string | boolean>,
  interactive: boolean,
  supabaseUrl: string,
  supabaseAnonKey: string,
  fixedPassphrase: string | undefined,
): Promise<{
  email: string;
  entitled: boolean;
  session: { accessToken: string; refreshToken: string };
}> {
  return retryIncorrectPassphrase(interactive, fixedPassphrase, async (passphrase) => {
    const email =
      optionString(options.email) ??
      (interactive
        ? unwrap(await text({ message: "Email", ...common }))
        : (() => {
            throw new Error(
              "Usage: fixmind login --email <email> --password <password> --passphrase <passphrase>",
            );
          })());
    const userPassword =
      optionString(options.password) ??
      (interactive
        ? unwrap(await password({ message: "Password", ...common }))
        : (() => {
            throw new Error("--password is required outside an interactive terminal.");
          })());
    return engine.login({
      supabaseUrl,
      supabaseAnonKey,
      email,
      password: userPassword,
      passphrase,
    });
  });
}

async function loginWithGithubInteractive(
  engine: ReturnType<typeof createSyncEngine>,
  supabaseUrl: string,
  supabaseAnonKey: string,
  fixedPassphrase: string | undefined,
): Promise<{
  email: string;
  entitled: boolean;
  session: { accessToken: string; refreshToken: string };
}> {
  let spinnerHandle = startSpinner("Opening your browser to sign in with GitHub...");
  let fallbackUrl: string | undefined;
  let githubSession: Awaited<ReturnType<typeof engine.loginWithGithub>>;
  try {
    githubSession = await engine.loginWithGithub({
      supabaseUrl,
      supabaseAnonKey,
      onAuthUrl: (url) => {
        fallbackUrl = url;
        spinnerHandle.stop("Browser opened.");
        log.message(`Didn't open? ${terminalLink("Click here to sign in", url)}`, common);
        spinnerHandle = startSpinner("Waiting for authentication...");
      },
    });
  } catch (error) {
    spinnerHandle.stop("GitHub sign in failed.");
    if (fallbackUrl) {
      log.message(
        `If the browser didn't open: ${terminalLink("Click here to sign in", fallbackUrl)}`,
        common,
      );
    }
    throw error;
  }
  spinnerHandle.stop("GitHub sign-in complete. Enter your sync passphrase.");
  return completeGithubLogin(
    engine,
    supabaseUrl,
    supabaseAnonKey,
    githubSession,
    fixedPassphrase,
    true,
  );
}

async function loginWithGithubNonInteractive(
  engine: ReturnType<typeof createSyncEngine>,
  supabaseUrl: string,
  supabaseAnonKey: string,
  fixedPassphrase: string | undefined,
): Promise<{
  email: string;
  entitled: boolean;
  session: { accessToken: string; refreshToken: string };
}> {
  const githubSession = await engine.loginWithGithub({
    supabaseUrl,
    supabaseAnonKey,
    onAuthUrl: (url) =>
      console.log(
        `Opening your browser to sign in with GitHub...\nIf it doesn't open, visit: ${url}`,
      ),
  });
  return completeGithubLogin(
    engine,
    supabaseUrl,
    supabaseAnonKey,
    githubSession,
    fixedPassphrase,
    false,
  );
}

async function completeGithubLogin(
  engine: ReturnType<typeof createSyncEngine>,
  supabaseUrl: string,
  supabaseAnonKey: string,
  githubSession: {
    email: string;
    userId: string;
    session: { accessToken: string; refreshToken: string };
  },
  fixedPassphrase: string | undefined,
  interactive: boolean,
): Promise<{
  email: string;
  entitled: boolean;
  session: { accessToken: string; refreshToken: string };
}> {
  return retryIncorrectPassphrase(interactive, fixedPassphrase, async (passphrase) =>
    engine.completeGithubLogin({
      supabaseUrl,
      supabaseAnonKey,
      email: githubSession.email,
      userId: githubSession.userId,
      session: githubSession.session,
      passphrase,
    }),
  );
}

async function runLogout(): Promise<void> {
  initializeDataDirectory();
  const store = createLessonStore();
  try {
    const engine = createSyncEngine(store);
    engine.logout();
    console.log("Logged out.");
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
