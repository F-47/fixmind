# Contributing

Thanks for taking a look.

## Requirements

- Node.js 22.13+
- npm 10+

## Install

From the repo root:

```bash
npm install
```

## Common commands

```bash
npm run build
npm test
npm run lint
npm run format
npm run dev:website
npm run dev:dashboard
```

## Workspace layout

- `packages/core` is the published `fixmind` package: CLI, MCP server, sync, validation, and tests.
- `packages/dashboard` is the React dashboard bundled into the core package build.
- `apps/website` is the marketing site.
- `apps/desktop` is the native Tauri shell that launches the local dashboard server and opens it in a webview.

## Making a change

1. Work in the smallest package that owns the behavior.
2. Keep docs in sync when a command, flag, or flow changes.
3. Run the relevant build or test command before opening a PR.
4. If you touch CLI or sync behavior, prefer adding or updating tests in `packages/core/test`.

## File size

Keep files small enough to read in one sitting. `npm run lint` (and CI) enforces:

- Source files: at most 400 lines.
- Test files (under `test/` or named `*.test.*`): at most 600 lines.

When a file nears the limit, split it by responsibility, not by line count: one module per concept, each with a small interface. `packages/core/src/sync/` is the example: one folder per feature, with `index.ts` as the only entry point other code imports from, and config, account, transfer, auto-sync, and the engine each in their own file behind it. Tests mirror it in `test/sync/`, with the shared fakes in `test/sync/fakes.ts`.

Files that were already over the limit are listed in `scripts/file-length-baseline.json` at their current size. They can shrink but not grow. When you split one, lower or remove its entry; the check prints a note when that's possible. Don't raise a baseline number or add a new entry to get past the check.

## Notes

- Do not commit secrets from `.env.local` or any local Supabase session files.
- If a change affects setup or onboarding, update `README.md` and the matching docs page together.
