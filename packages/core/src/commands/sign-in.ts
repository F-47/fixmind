import { log, password } from "@clack/prompts";
import { common, optionString, startSpinner, terminalLink, text, unwrap } from "../cli-utils.js";
import type { GithubLoginResult, SyncEngine } from "../sync/index.js";

type Options = Record<string, string | boolean>;

export interface SupabaseCredentials {
  supabaseUrl: string;
  supabaseAnonKey: string;
}

const DEFAULT_SUPABASE_URL = "https://jpczzgekindvuivnwjuw.supabase.co";
const DEFAULT_SUPABASE_ANON_KEY =
  "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImpwY3p6Z2VraW5kdnVpdm53anV3Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODIwNzEyMjEsImV4cCI6MjA5NzY0NzIyMX0.qG-9H5BZi3sKHVQrzL3iI9ALmJgoTizLCU4Bxzpw0Bo";

export function resolveSupabaseCredentials(options: Options): SupabaseCredentials {
  return {
    supabaseUrl:
      optionString(options.url) ?? process.env.FIXMIND_SUPABASE_URL ?? DEFAULT_SUPABASE_URL,
    supabaseAnonKey:
      optionString(options.key) ??
      process.env.FIXMIND_SUPABASE_ANON_KEY ??
      DEFAULT_SUPABASE_ANON_KEY,
  };
}

export function usesPasswordLogin(options: Options): boolean {
  return Boolean(optionString(options.email) || options["password-login"]);
}

export async function readEmailAndPassword(
  options: Options,
  interactive: boolean,
): Promise<{ email: string; password: string }> {
  const email =
    optionString(options.email) ??
    (interactive
      ? unwrap(await text({ message: "Email", ...common }))
      : (() => {
          throw new Error(
            "--email and --password are required with --password-login outside an interactive terminal.",
          );
        })());
  const userPassword =
    optionString(options.password) ??
    (interactive
      ? unwrap(await password({ message: "Password", ...common }))
      : (() => {
          throw new Error("--password is required outside an interactive terminal.");
        })());
  return { email, password: userPassword };
}

export async function signInWithGithub(
  engine: SyncEngine,
  credentials: SupabaseCredentials,
  interactive: boolean,
): Promise<SupabaseCredentials & GithubLoginResult> {
  const session = interactive
    ? await loginWithGithubInteractive(engine, credentials)
    : await loginWithGithubNonInteractive(engine, credentials);
  return { ...credentials, ...session };
}

async function loginWithGithubInteractive(
  engine: SyncEngine,
  credentials: SupabaseCredentials,
): Promise<GithubLoginResult> {
  let spinnerHandle = startSpinner("Opening your browser to sign in with GitHub...");
  let fallbackUrl: string | undefined;
  let githubSession: GithubLoginResult;
  try {
    githubSession = await engine.loginWithGithub({
      ...credentials,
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
  spinnerHandle.stop("GitHub sign-in complete.");
  return githubSession;
}

function loginWithGithubNonInteractive(
  engine: SyncEngine,
  credentials: SupabaseCredentials,
): Promise<GithubLoginResult> {
  return engine.loginWithGithub({
    ...credentials,
    onAuthUrl: (url) =>
      console.log(
        `Opening your browser to sign in with GitHub...\nIf it doesn't open, visit: ${url}`,
      ),
  });
}

export async function withSyncSpinner<T>(
  interactive: boolean,
  message: string,
  action: () => Promise<T>,
): Promise<T> {
  if (!interactive) return action();
  const spinnerHandle = startSpinner(message);
  try {
    return await action();
  } finally {
    spinnerHandle.stop("Sync check finished.");
  }
}
