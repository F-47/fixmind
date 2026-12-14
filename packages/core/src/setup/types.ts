export const CLIENT_NAMES = {
  claude: "Claude",
  codex: "Codex",
  cursor: "Cursor",
  opencode: "OpenCode",
  vscode: "VS Code",
  copilot: "Copilot CLI",
  pi: "Pi",
} as const;

export type SupportedClient = keyof typeof CLIENT_NAMES;

export const SUPPORTED_CLIENTS = Object.keys(CLIENT_NAMES) as SupportedClient[];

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
