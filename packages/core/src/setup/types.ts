import { profiles } from "./profiles/index.js";

export type SupportedClient = keyof typeof profiles;

export const SUPPORTED_CLIENTS = Object.keys(profiles) as SupportedClient[];

export const DETECTION_ORDER: SupportedClient[] = [
  "codex",
  ...SUPPORTED_CLIENTS.filter((client) => client !== "codex"),
];

export const CLIENT_NAMES = Object.fromEntries(
  SUPPORTED_CLIENTS.map((id) => [id, profiles[id].name]),
) as Record<SupportedClient, string>;

export type JsonFileClient = "opencode" | "vscode" | "copilot" | "pi";

export type SetupScope = "user" | "project";

export interface ServerCommand {
  command: string;
  args: string[];
}

export interface SetupResult {
  client: SupportedClient;
  status: "configured" | "already_configured" | "dry_run" | "unavailable" | "failed";
  detail: string;
}

export interface SetupOptions {
  clients: SupportedClient[];
  scope?: SetupScope;
  projectDirectory?: string;
  dryRun?: boolean;
  homeDirectory?: string;
  platform?: NodeJS.Platform;
  run?: (command: string, args: string[]) => string;
}
