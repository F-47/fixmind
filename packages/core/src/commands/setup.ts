import { spawn } from "node:child_process";
import { stdin, stdout } from "node:process";
import { fileURLToPath } from "node:url";
import { confirm, isCancel } from "@clack/prompts";
import {
  common,
  intro,
  isAddressInUseError,
  multiselect,
  note,
  optionalPort,
  optionString,
  parseList,
  select,
  supportedClientOptions,
  unwrap,
  validateClients,
  validateScope,
} from "../cli-utils.js";
import { readConfig, setCaptureMode } from "../config.js";
import { createLessons, pushOnFlush } from "../lessons/index.js";

import {
  configureClients,
  configureInstructions,
  configurePermissions,
  DETECTION_ORDER,
  detectClients,
  genericMcpConfiguration,
  profiles,
  type SetupScope,
} from "../setup/index.js";
import { installStarterLessons, starterLessonCount } from "../starter-lessons/index.js";
import { createLessonStore, initializeDataDirectory } from "../storage/index.js";
import type { CommandDefinition } from "./registry.js";
import { chooseCaptureMode, validateCaptureMode } from "./settings.js";

export const setupCommand: CommandDefinition = {
  names: ["setup"],
  usage: [
    `  fixmind setup [--client ${DETECTION_ORDER.join(",")}] [--scope user|project] [--capture-mode strict|balanced] [--dry-run] [--no-dashboard] [--starter-pack] [--session-start-hook]`,
  ],
  kind: "standalone",
  run: ({ options }) => runSetup(options),
};

async function runSetup(options: Record<string, string | boolean>): Promise<void> {
  const paths = initializeDataDirectory();
  const config = readConfig();
  const detected = detectClients();
  const supplied = parseList(optionString(options.client));
  let clients = supplied.length ? validateClients(supplied) : detected;

  const suppliedScope = optionString(options.scope);
  let scope: SetupScope = suppliedScope ? validateScope(suppliedScope) : "user";
  const projectDirectory = process.cwd();
  const captureModeInput = optionString(options["capture-mode"]);

  const interactive = stdin.isTTY && stdout.isTTY;
  if (interactive) {
    intro("Configure Learning Lessons", common);
  }
  const captureMode = captureModeInput
    ? validateCaptureMode(captureModeInput)
    : await chooseCaptureMode(config.captureMode, interactive);
  if (!options["dry-run"] && captureMode !== config.captureMode) {
    setCaptureMode(captureMode);
  }
  if (!supplied.length && interactive) {
    note("Pick the AI clients that should receive the MCP server configuration.", "Setup", common);
    const selected = unwrap(
      await multiselect({
        message: "Clients to configure",
        options: supportedClientOptions(detected),
        initialValues: detected,
        required: false,
        ...common,
      }),
    );
    clients = validateClients(selected);
  }

  if (!suppliedScope && interactive) {
    const selectedScope = unwrap(
      await select({
        message: "Where should fixmind be configured?",
        options: [
          {
            value: "user",
            label: "This device",
            hint: "Available in every project (~/.claude, ~/.cursor, ...)",
          },
          {
            value: "project",
            label: "This project only",
            hint: `Stored inside ${projectDirectory}`,
          },
        ],
        initialValue: "user",
        ...common,
      }),
    );
    scope = selectedScope as SetupScope;
  }

  if (clients.length === 0) {
    console.log("No supported clients detected. Add this configuration to any stdio MCP client:");
    console.log(JSON.stringify(genericMcpConfiguration(), null, 2));
    return;
  }

  const dryRun = Boolean(options["dry-run"]);
  const setupOptions = { clients, scope, projectDirectory, dryRun };
  const results = configureClients(setupOptions);
  if (results.some((result) => result.status === "failed")) process.exitCode = 1;
  const instructions = configureInstructions(setupOptions);
  const permissions = configurePermissions(setupOptions);
  logSetupResults(
    paths.directory,
    scope,
    captureMode,
    results,
    instructions,
    permissions,
    projectDirectory,
  );

  if (options["starter-pack"] || (interactive && (await askStarterPack()))) {
    await installStarterPack(dryRun);
  }

  for (const client of new Set(clients)) {
    const hook = profiles[client].hook;
    if (!hook?.setupPrompt) continue;
    if (
      options["session-start-hook"] ||
      (interactive && (await askSessionStartHook(hook.setupPrompt)))
    ) {
      const hookResult = hook.configure({ scope, projectDirectory, dryRun });
      console.log(`${hook.label}: ${hookResult.status} - ${hookResult.filePath}`);
    }
  }

  if (!logSetupFollowUp(options, interactive)) return;
  await handleSetupNextAction(options);
}

async function askSessionStartHook(message: string): Promise<boolean> {
  return unwrap(
    await confirm({
      message,
      initialValue: false,
      ...common,
    }),
  );
}

async function askStarterPack(): Promise<boolean> {
  return unwrap(
    await confirm({
      message: `Load ${starterLessonCount()} starter lessons to try reviews and memory?`,
      initialValue: false,
      ...common,
    }),
  );
}

async function installStarterPack(dryRun: boolean): Promise<void> {
  if (dryRun) {
    console.log(`Starter lessons: would install ${starterLessonCount()} examples.`);
    return;
  }
  const store = createLessonStore();
  const push = pushOnFlush(store);
  try {
    const result = installStarterLessons(store, createLessons({ store, onChange: push.onChange }));
    console.log(
      result.skipped
        ? "Starter lessons: already installed."
        : `Starter lessons: installed ${result.installed} examples.`,
    );
  } finally {
    try {
      await push.flush();
    } finally {
      store.close();
    }
  }
}

function setupSummaryLine(scope: SetupScope, projectDirectory: string): string {
  return scope === "project"
    ? `Scope: this project only (${projectDirectory}).`
    : "Scope: this device (every project).";
}

function logSetupResults(
  pathsDirectory: string,
  scope: SetupScope,
  captureMode: "strict" | "balanced",
  results: Array<{ client: string; status: string; detail: string }>,
  instructions: Array<{ client: string; status: string; filePath: string; detail?: string }>,
  permissions: Array<{ client: string; status: string; filePath: string }>,
  projectDirectory: string,
): void {
  console.log(`Local data initialized at ${pathsDirectory}.`);
  console.log(setupSummaryLine(scope, projectDirectory));
  console.log(`Capture mode: ${captureMode}.`);
  for (const result of results)
    console.log(`${result.client}: ${result.status} - ${result.detail}`);
  for (const result of instructions)
    console.log(
      `${result.client} instructions: ${result.status} - ${result.detail || result.filePath}`,
    );
  for (const result of permissions)
    console.log(`${result.client} permissions: ${result.status} - ${result.filePath}`);
  console.log("Restart configured AI clients so they discover the MCP server.");
}

function logSetupFollowUp(
  options: Record<string, string | boolean>,
  interactive: boolean,
): boolean {
  if (options["dry-run"] || options["no-dashboard"] || !interactive) {
    console.log(
      "Run `npx fixmind dashboard` to open the local dashboard, or `npx fixmind login` to enable sync.",
    );
    return false;
  }
  return true;
}

async function handleSetupNextAction(options: Record<string, string | boolean>): Promise<void> {
  const nextAction = await select({
    message: "What would you like to do next?",
    options: [
      {
        value: "dashboard",
        label: "Open dashboard",
        hint: "Launch the local dashboard in your browser.",
      },
      { value: "login", label: "Sign in now", hint: "Set up encrypted sync on this machine." },
      {
        value: "done",
        label: "Finish setup",
        hint: "Return to the terminal without opening anything.",
      },
    ],
    initialValue: "done",
    ...common,
  });

  if (isCancel(nextAction) || nextAction === "done") return;
  if (nextAction === "login") {
    await launchLoginCommand();
    return;
  }

  const { startDashboard } = await import("../dashboard.js");
  try {
    const handle = await startDashboard({ port: optionalPort(options.port), open: true });
    console.log(`Fixmind dashboard: ${handle.openUrl}`);
    console.log("Press Ctrl+C to stop.");
  } catch (error) {
    if (isAddressInUseError(error)) {
      const port = optionalPort(options.port) ?? 4317;
      console.log(`Dashboard is already running on 127.0.0.1:${port}; skipping a second launch.`);
      return;
    }
    throw error;
  }
}

async function launchLoginCommand(): Promise<void> {
  const launcherPath = fileURLToPath(new URL("../launcher.js", import.meta.url));
  await new Promise<void>((resolve, reject) => {
    const child = spawn(process.execPath, [launcherPath, "login"], {
      stdio: "inherit",
      windowsHide: true,
    });
    child.on("error", reject);
    child.on("exit", (code) => {
      if (code === 0) resolve();
      else reject(new Error(`fixmind login exited with code ${code ?? "unknown"}.`));
    });
  });
}
