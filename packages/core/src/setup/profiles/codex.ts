import type { ClientProfile } from "../profile.js";

export const codex: ClientProfile = {
  name: "Codex",
  command: "codex",
  mcp: { scoped: false, projectNote: " (codex has no project scope; registered globally instead)" },
  instructions: { project: "AGENTS.md", user: ".codex/AGENTS.md" },
};
