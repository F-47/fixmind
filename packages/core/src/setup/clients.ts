import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { isRecord } from "../utils.js";
import { readConfigFile, writeConfigFile } from "./config-file.js";
import type { CliClientSpec, JsonFileClientSpec } from "./profile.js";
import { profiles } from "./profiles/index.js";
import { commandExists, formatCommand, isMissingCommandError, runCommand } from "./shared.js";
import type {
  ServerCommand,
  SetupOptions,
  SetupResult,
  SetupScope,
  SupportedClient,
} from "./types.js";
import { DETECTION_ORDER } from "./types.js";

export function mcpServerCommand(platform: NodeJS.Platform = process.platform): ServerCommand {
  return platform === "win32"
    ? { command: "cmd", args: ["/c", "npx", "-y", "fixmind", "mcp"] }
    : { command: "npx", args: ["-y", "fixmind", "mcp"] };
}

export function detectClients(homeDirectory = os.homedir()): SupportedClient[] {
  return DETECTION_ORDER.filter((client) => {
    const { command, detectDirectory } = profiles[client];
    return (
      commandExists(command) ||
      Boolean(detectDirectory && fs.existsSync(path.join(homeDirectory, detectDirectory)))
    );
  });
}

export function configureClients(options: SetupOptions): SetupResult[] {
  const homeDirectory = options.homeDirectory ?? os.homedir();
  const projectDirectory = options.projectDirectory ?? process.cwd();
  const scope = options.scope ?? "user";
  const platform = options.platform ?? process.platform;
  const run = options.run ?? runCommand;
  const serverCommand = mcpServerCommand(platform);
  return options.clients.map((client) => {
    try {
      return configureClient(client);
    } catch (error) {
      return {
        client,
        status: "failed" as const,
        detail: error instanceof Error ? error.message : String(error),
      };
    }
  });

  function configureClient(client: SupportedClient): SetupResult {
    const spec = profiles[client].mcp;
    if ("fileName" in spec) {
      return configureJsonFileClient(
        spec,
        client,
        homeDirectory,
        projectDirectory,
        scope,
        platform,
        serverCommand,
        Boolean(options.dryRun),
      );
    }
    return configureCliClient(spec, client, serverCommand, Boolean(options.dryRun), run, scope);
  }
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
  spec: CliClientSpec,
  client: SupportedClient,
  server: ServerCommand,
  dryRun: boolean,
  run: (command: string, args: string[]) => string,
  scope: SetupScope,
): SetupResult {
  const command = profiles[client].command;
  const getArgs = ["mcp", "get", "fixmind"];
  try {
    run(command, getArgs);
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

  const addArgs = spec.scoped
    ? ["mcp", "add", "--scope", scope, "fixmind", "--", server.command, ...server.args]
    : ["mcp", "add", "fixmind", "--", server.command, ...server.args];
  if (!dryRun) {
    try {
      run(command, addArgs);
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
  const note = scope === "project" ? (spec.projectNote ?? "") : "";
  return {
    client,
    status: dryRun ? "dry_run" : "configured",
    detail: `${formatCommand(command, addArgs)}${note}`,
  };
}

function configureJsonFileClient(
  spec: JsonFileClientSpec,
  client: SupportedClient,
  homeDirectory: string,
  projectDirectory: string,
  scope: SetupScope,
  platform: NodeJS.Platform,
  server: ServerCommand,
  dryRun: boolean,
): SetupResult {
  const label = profiles[client].name;
  const directory = spec.scopeDirectory(homeDirectory, projectDirectory, scope, platform);
  const filePath = path.join(directory, spec.fileName);
  const config = readConfigFile(filePath, label, spec.checkComments ?? true);
  const existingServers = config[spec.wrapperKey];
  const servers = isRecord(existingServers) ? { ...existingServers } : {};
  if (isRecord(servers.fixmind)) {
    return {
      client,
      status: "already_configured",
      detail: `${label} already has fixmind in ${filePath}.`,
    };
  }

  servers.fixmind = spec.serverEntry(server);
  const updated = { ...config, [spec.wrapperKey]: servers };
  if (!dryRun) {
    writeConfigFile(filePath, updated, { scope, projectDirectory });
  }
  return {
    client,
    status: dryRun ? "dry_run" : "configured",
    detail: `${dryRun ? "Would update" : "Updated"} ${filePath}`,
  };
}
