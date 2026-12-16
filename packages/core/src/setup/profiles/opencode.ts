import path from "node:path";
import type { ClientProfile } from "../profile.js";

export const opencode: ClientProfile = {
  name: "OpenCode",
  command: "opencode",
  detectDirectory: ".config/opencode",
  mcp: {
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
  instructions: { project: "AGENTS.md", user: ".config/opencode/AGENTS.md" },
};
