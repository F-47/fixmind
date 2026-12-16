export {
  configureClients,
  detectClients,
  genericMcpConfiguration,
  mcpServerCommand,
} from "./clients.js";

export {
  configureInstructions,
  hasInstructions,
  type InstructionResult,
  instructionFilePath,
} from "./instructions.js";

export {
  type ClaudePermissionState,
  claudePermissionState,
  configurePermissions,
  FIXMIND_SAVE_TOOL,
  type PermissionResult,
} from "./permissions.js";

export { profiles } from "./profiles/index.js";

export { commandExists } from "./shared.js";

export type {
  JsonFileClient,
  ServerCommand,
  SetupOptions,
  SetupResult,
  SetupScope,
  SupportedClient,
} from "./types.js";

export { CLIENT_NAMES, DETECTION_ORDER, SUPPORTED_CLIENTS } from "./types.js";
