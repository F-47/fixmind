import type { PermissionResult } from "./permissions.js";
import type { ServerCommand, SetupOptions, SetupScope } from "./types.js";

export interface JsonFileClientSpec {
  checkComments?: boolean;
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

export interface CliClientSpec {
  scoped: boolean;
  projectNote?: string;
}

export interface ClientProfile {
  name: string;
  command: string;
  detectDirectory?: string;
  mcp: JsonFileClientSpec | CliClientSpec;
  instructions: {
    project: string;
    user?: string;
    unsupported?: string;
    marker?: string;
    render?: (body: string) => string;
  };
  permission?: (options: SetupOptions) => PermissionResult;
  hook?: {
    defaultScope: SetupScope;
    label: string;
    projectOnlyError?: string;
    setupPrompt?: string;
    restartHint?: string;
    configure: (options: Omit<SetupOptions, "clients">) => { status: string; filePath: string };
  };
}
