import { profiles } from "./profiles/index.js";
import type { SetupOptions } from "./types.js";

export {
  type ClaudePermissionState,
  claudePermissionState,
  FIXMIND_SAVE_TOOL,
} from "./profiles/claude.js";

export interface PermissionResult {
  client: "claude";
  status: "configured" | "already_configured" | "dry_run";
  filePath: string;
}

export function configurePermissions(options: SetupOptions): PermissionResult[] {
  return options.clients.flatMap((client) => profiles[client].permission?.(options) ?? []);
}
