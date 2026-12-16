import path from "node:path";
import type { ClientProfile } from "../profile.js";

export const copilotInstructions = {
  project: ".github/copilot-instructions.md",
  unsupported:
    "This client reads .github/copilot-instructions.md from the project; rerun setup with --scope project to write Fixmind instructions.",
};

export const copilot: ClientProfile = {
  name: "Copilot CLI",
  command: "copilot",
  detectDirectory: ".copilot",
  mcp: {
    fileName: "mcp-config.json",
    wrapperKey: "mcpServers",
    scopeDirectory: (homeDirectory, projectDirectory, scope) =>
      scope === "user" ? path.join(homeDirectory, ".copilot") : projectDirectory,
    serverEntry: (server) => ({ type: "stdio", command: server.command, args: server.args }),
  },
  instructions: copilotInstructions,
};
