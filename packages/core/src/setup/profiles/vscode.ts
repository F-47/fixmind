import path from "node:path";
import type { ClientProfile } from "../profile.js";
import { copilotInstructions } from "./copilot.js";

function vscodeUserProfileDirectory(
  homeDirectory: string,
  platform: NodeJS.Platform = process.platform,
): string {
  if (platform === "win32") return path.join(homeDirectory, "AppData", "Roaming", "Code", "User");
  if (platform === "darwin")
    return path.join(homeDirectory, "Library", "Application Support", "Code", "User");
  return path.join(homeDirectory, ".config", "Code", "User");
}

export const vscode: ClientProfile = {
  name: "VS Code",
  command: "code",
  mcp: {
    fileName: "mcp.json",
    wrapperKey: "servers",
    scopeDirectory: (homeDirectory, projectDirectory, scope, platform) =>
      scope === "user"
        ? vscodeUserProfileDirectory(homeDirectory, platform)
        : path.join(projectDirectory, ".vscode"),
    serverEntry: (server) => ({ type: "stdio", command: server.command, args: server.args }),
  },
  instructions: copilotInstructions,
};
