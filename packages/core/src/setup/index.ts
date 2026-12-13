export {
  configureClients,
  detectClients,
  genericMcpConfiguration,
  mcpServerCommand,
} from "./clients.js";
export {
  configureInstructions,
  type InstructionResult,
  instructionFilePath,
} from "./instructions.js";
export { configurePermissions, type PermissionResult } from "./permissions.js";
export { commandExists } from "./shared.js";
export type {
  JsonFileClient,
  ServerCommand,
  SetupOptions,
  SetupResult,
  SetupScope,
  SupportedClient,
} from "./types.js";
