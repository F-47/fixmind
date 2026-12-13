export type SupportedClient =
  | "codex"
  | "claude"
  | "cursor"
  | "opencode"
  | "vscode"
  | "copilot"
  | "pi";

// JSON-file clients (OpenCode, VS Code, Copilot CLI, Pi) are configured by
// editing their config files directly instead of shelling out to a CLI.
export type JsonFileClient = "opencode" | "vscode" | "copilot" | "pi";

// "user" configures the client globally, so the MCP server is available in every
// project on this device. "project" scopes the configuration to a single project
// directory instead, so it only applies there (and can be checked into version control).
export type SetupScope = "user" | "project";

export interface ServerCommand {
  command: string;
  args: string[];
}

export interface SetupResult {
  client: SupportedClient;
  status: "configured" | "already_configured" | "dry_run" | "unavailable";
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
