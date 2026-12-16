import { optionString, validateScope } from "../cli-utils.js";
import { profiles, SUPPORTED_CLIENTS } from "../setup/index.js";
import type { CommandDefinition } from "./registry.js";

const hookClients = SUPPORTED_CLIENTS.filter((client) => profiles[client].hook);
const usage = `fixmind hooks <${hookClients.join("|")}> [--scope user|project]`;

export const hooksCommand: CommandDefinition = {
  names: ["hooks"],
  usage: [`  ${usage}`],
  kind: "standalone",
  run: ({ options, positionals }) => {
    const client = hookClients.find((id) => id === positionals[0]);
    const hook = client && profiles[client].hook;
    if (!hook) {
      throw new Error(`Usage: ${usage}`);
    }
    const scopeInput = optionString(options.scope);
    const scope = scopeInput ? validateScope(scopeInput) : hook.defaultScope;
    if (scope === "user" && hook.projectOnlyError) throw new Error(hook.projectOnlyError);
    const result = hook.configure({ scope });
    const hint = result.status === "configured" ? (hook.restartHint ?? "") : "";
    console.log(`${hook.label}: ${result.status} - ${result.filePath}${hint}`);
  },
};
