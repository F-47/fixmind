import path from "node:path";
import type { ClientProfile } from "../profile.js";

export const pi: ClientProfile = {
  name: "Pi",
  command: "pi",
  detectDirectory: ".pi",
  mcp: {
    fileName: "mcp.json",
    wrapperKey: "mcpServers",
    scopeDirectory: (homeDirectory, projectDirectory, scope) =>
      scope === "user"
        ? path.join(homeDirectory, ".pi", "agent")
        : path.join(projectDirectory, ".pi"),
    serverEntry: (server) => ({ command: server.command, args: server.args }),
  },
  instructions: {
    project: "AGENTS.md",
    unsupported:
      "Pi reads AGENTS.md from the project; rerun setup with --scope project to write Fixmind instructions.",
  },
};
