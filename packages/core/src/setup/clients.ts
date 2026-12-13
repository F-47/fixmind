import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  commandExists,
  formatCommand,
  isMissingCommandError,
  isRecord,
  resolveScopeDirectory,
  runCommand,
} from "./shared.js";
import type {
  JsonFileClient,
  ServerCommand,
  SetupOptions,
  SetupResult,
  SetupScope,
  SupportedClient,
} from "./types.js";

export function mcpServerCommand(platform: NodeJS.Platform = process.platform): ServerCommand {
  return platform === "win32"
    ? { command: "cmd", args: ["/c", "npx", "-y", "fixmind", "mcp"] }
    : { command: "npx", args: ["-y", "fixmind", "mcp"] };
}

export function detectClients(homeDirectory = os.homedir()): SupportedClient[] {
  const detected: SupportedClient[] = [];
  if (commandExists("codex")) detected.push("codex");
  if (commandExists("claude")) detected.push("claude");
  if (commandExists("cursor") || fs.existsSync(path.join(homeDirectory, ".cursor")))
    detected.push("cursor");
  if (commandExists("opencode") || fs.existsSync(path.join(homeDirectory, ".config", "opencode")))
    detected.push("opencode");
  if (commandExists("code")) detected.push("vscode");
  if (commandExists("copilot") || fs.existsSync(path.join(homeDirectory, ".copilot")))
    detected.push("copilot");
  if (commandExists("pi") || fs.existsSync(path.join(homeDirectory, ".pi"))) detected.push("pi");
  return detected;
}

export function configureClients(options: SetupOptions): SetupResult[] {
  const homeDirectory = options.homeDirectory ?? os.homedir();
  const projectDirectory = options.projectDirectory ?? process.cwd();
  const scope = options.scope ?? "user";
  const platform = options.platform ?? process.platform;
  const run = options.run ?? runCommand;
  const serverCommand = mcpServerCommand(platform);
  return options.clients.map((client) => {
    if (client === "cursor") {
      return configureCursor(
        homeDirectory,
        projectDirectory,
        scope,
        serverCommand,
        Boolean(options.dryRun),
      );
    }
    if (client === "opencode" || client === "vscode" || client === "copilot" || client === "pi") {
      return configureJsonFileClient(
        client,
        homeDirectory,
        projectDirectory,
        scope,
        platform,
        serverCommand,
        Boolean(options.dryRun),
      );
    }
    return configureCliClient(client, serverCommand, Boolean(options.dryRun), run, scope);
  });
}

export function genericMcpConfiguration(
  platform: NodeJS.Platform = process.platform,
): Record<string, unknown> {
  const server = mcpServerCommand(platform);
  return {
    mcpServers: {
      fixmind: {
        command: server.command,
        args: server.args,
      },
    },
  };
}

function configureCliClient(
  client: "codex" | "claude",
  server: ServerCommand,
  dryRun: boolean,
  run: (command: string, args: string[]) => string,
  scope: SetupScope,
): SetupResult {
  const getArgs = ["mcp", "get", "fixmind"];
  try {
    run(client, getArgs);
    return {
      client,
      status: "already_configured",
      detail: `${client} already has an MCP server named fixmind.`,
    };
  } catch (error) {
    if (isMissingCommandError(error)) {
      return {
        client,
        status: "unavailable",
        detail: `${client} is not available on PATH, so fixmind was not configured for it.`,
      };
    }
    // The client reports a non-zero status when the named server is absent.
  }

  // The Codex CLI has no project-scope flag for `mcp add`, so a project-scoped
  // request still registers the server globally; the detail message says so.
  const addArgs =
    client === "claude"
      ? ["mcp", "add", "--scope", scope, "fixmind", "--", server.command, ...server.args]
      : ["mcp", "add", "fixmind", "--", server.command, ...server.args];
  if (!dryRun) {
    try {
      run(client, addArgs);
    } catch (error) {
      if (isMissingCommandError(error)) {
        return {
          client,
          status: "unavailable",
          detail: `${client} is not available on PATH, so fixmind was not configured for it.`,
        };
      }
      throw error;
    }
  }
  const note =
    client === "codex" && scope === "project"
      ? " (codex has no project scope; registered globally instead)"
      : "";
  return {
    client,
    status: dryRun ? "dry_run" : "configured",
    detail: `${formatCommand(client, addArgs)}${note}`,
  };
}

function configureCursor(
  homeDirectory: string,
  projectDirectory: string,
  scope: SetupScope,
  server: ServerCommand,
  dryRun: boolean,
): SetupResult {
  const directory = path.join(
    resolveScopeDirectory(homeDirectory, projectDirectory, scope),
    ".cursor",
  );
  const filePath = path.join(directory, "mcp.json");
  let config: Record<string, unknown> = {};
  if (fs.existsSync(filePath)) {
    try {
      config = JSON.parse(fs.readFileSync(filePath, "utf8")) as Record<string, unknown>;
    } catch (error) {
      throw new Error(
        `Cannot configure Cursor because ${filePath} contains invalid JSON: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  }

  const servers = isRecord(config.mcpServers) ? { ...config.mcpServers } : {};
  if (isRecord(servers.fixmind)) {
    return {
      client: "cursor",
      status: "already_configured",
      detail: `Cursor already has fixmind in ${filePath}.`,
    };
  }

  servers.fixmind = { command: server.command, args: server.args };
  const updated = { ...config, mcpServers: servers };
  if (!dryRun) {
    fs.mkdirSync(directory, { recursive: true });
    if (fs.existsSync(filePath)) {
      fs.copyFileSync(filePath, `${filePath}.backup`);
    }
    fs.writeFileSync(filePath, `${JSON.stringify(updated, null, 2)}\n`, "utf8");
  }
  return {
    client: "cursor",
    status: dryRun ? "dry_run" : "configured",
    detail: `${dryRun ? "Would update" : "Updated"} ${filePath}`,
  };
}

interface JsonFileClientSpec {
  label: string;
  fileName: string;
  wrapperKey: string;
  scopeDirectory: (
    homeDirectory: string,
    projectDirectory: string,
    scope: SetupScope,
    platform: NodeJS.Platform,
  ) => string;
  serverEntry: (server: ServerCommand) => Record<string, unknown>;
}

const JSON_FILE_CLIENTS: Record<JsonFileClient, JsonFileClientSpec> = {
  opencode: {
    label: "OpenCode",
    fileName: "opencode.json",
    wrapperKey: "mcp",
    scopeDirectory: (homeDirectory, projectDirectory, scope) =>
      scope === "user" ? path.join(homeDirectory, ".config", "opencode") : projectDirectory,
    serverEntry: (server) => ({
      type: "local",
      command: [server.command, ...server.args],
      enabled: true,
    }),
  },
  vscode: {
    label: "VS Code",
    fileName: "mcp.json",
    wrapperKey: "servers",
    scopeDirectory: (homeDirectory, projectDirectory, scope, platform) =>
      scope === "user"
        ? vscodeUserProfileDirectory(homeDirectory, platform)
        : path.join(projectDirectory, ".vscode"),
    serverEntry: (server) => ({ type: "stdio", command: server.command, args: server.args }),
  },
  copilot: {
    label: "Copilot CLI",
    fileName: "mcp-config.json",
    wrapperKey: "mcpServers",
    scopeDirectory: (homeDirectory, projectDirectory, scope) =>
      scope === "user" ? path.join(homeDirectory, ".copilot") : projectDirectory,
    serverEntry: (server) => ({ type: "stdio", command: server.command, args: server.args }),
  },
  pi: {
    label: "Pi",
    fileName: "mcp.json",
    wrapperKey: "mcpServers",
    scopeDirectory: (homeDirectory, projectDirectory, scope) =>
      scope === "user"
        ? path.join(homeDirectory, ".pi", "agent")
        : path.join(projectDirectory, ".pi"),
    serverEntry: (server) => ({ command: server.command, args: server.args }),
  },
};

function vscodeUserProfileDirectory(
  homeDirectory: string,
  platform: NodeJS.Platform = process.platform,
): string {
  if (platform === "win32") return path.join(homeDirectory, "AppData", "Roaming", "Code", "User");
  if (platform === "darwin")
    return path.join(homeDirectory, "Library", "Application Support", "Code", "User");
  return path.join(homeDirectory, ".config", "Code", "User");
}

// OpenCode, VS Code, Copilot CLI, and Pi do not expose an `mcp add`-style CLI,
// so setup writes a fixmind entry into their JSON config files while keeping
// any other servers and settings already present.
function configureJsonFileClient(
  client: JsonFileClient,
  homeDirectory: string,
  projectDirectory: string,
  scope: SetupScope,
  platform: NodeJS.Platform,
  server: ServerCommand,
  dryRun: boolean,
): SetupResult {
  const spec = JSON_FILE_CLIENTS[client];
  const directory = spec.scopeDirectory(homeDirectory, projectDirectory, scope, platform);
  const filePath = path.join(directory, spec.fileName);
  let config: Record<string, unknown> = {};
  if (fs.existsSync(filePath)) {
    try {
      const raw = fs.readFileSync(filePath, "utf8");
      if (hasJsonComments(raw)) {
        throw new Error(
          `${filePath} contains JSON comments, which fixmind setup cannot rewrite safely. Remove the comments or add the fixmind server entry by hand.`,
        );
      }
      config = JSON.parse(raw) as Record<string, unknown>;
    } catch (error) {
      throw new Error(
        `Cannot configure ${spec.label} because ${filePath} contains invalid JSON: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  }

  const existingServers = config[spec.wrapperKey];
  const servers = isRecord(existingServers) ? { ...existingServers } : {};
  if (isRecord(servers.fixmind)) {
    return {
      client,
      status: "already_configured",
      detail: `${spec.label} already has fixmind in ${filePath}.`,
    };
  }

  servers.fixmind = spec.serverEntry(server);
  const updated = { ...config, [spec.wrapperKey]: servers };
  if (!dryRun) {
    fs.mkdirSync(directory, { recursive: true });
    if (fs.existsSync(filePath)) {
      fs.copyFileSync(filePath, `${filePath}.backup`);
    }
    fs.writeFileSync(filePath, `${JSON.stringify(updated, null, 2)}\n`, "utf8");
  }
  return {
    client,
    status: dryRun ? "dry_run" : "configured",
    detail: `${dryRun ? "Would update" : "Updated"} ${filePath}`,
  };
}

function hasJsonComments(text: string): boolean {
  let inString = false;
  let escaped = false;
  for (let i = 0; i < text.length; i++) {
    const character = text[i];
    if (inString) {
      if (escaped) escaped = false;
      else if (character === "\\") escaped = true;
      else if (character === '"') inString = false;
      continue;
    }
    if (character === '"') {
      inString = true;
    } else if (character === "/" && (text[i + 1] === "/" || text[i + 1] === "*")) {
      return true;
    }
  }
  return false;
}
