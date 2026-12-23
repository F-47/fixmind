# CLI reference

This page lists every `fixmind` command and flag. If you're new here, start with [Quickstart](quickstart.md) first. For the MCP tool an agent calls automatically, see [MCP Integration](mcp-integration.md). For what a lesson actually contains, see [Lesson Schema](lesson-schema.md).

## Setup

### `fixmind setup`

Sets up Claude Code, Cursor, Codex, OpenCode, VS Code, Copilot CLI, and Pi, then registers the MCP server with whichever ones you pick.

```bash
fixmind setup
fixmind setup --client codex,claude,cursor,opencode,vscode,copilot,pi
fixmind setup --capture-mode balanced
fixmind setup --client cursor --dry-run
fixmind setup --scope project
fixmind setup --starter-pack
```

| Flag                                | Default      | Meaning                                                                                                                                                                                                                                                                                                                                                                                                              |
| ----------------------------------- | ------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `--client <list>`                   | autodetected | Comma-separated clients to configure: `codex`, `claude`, `cursor`, `opencode`, `vscode`, `copilot`, `pi`. Skips the interactive picker.                                                                                                                                                                                                                                                                              |
| `--scope <user\|project>`           | `user`       | `user` configures the client globally (every project on this device). `project` scopes the config and instruction files to the current directory instead. Codex has no project-scope flag, so a project-scoped request for it still registers globally. VS Code, Copilot CLI, and Pi write instructions only at project scope, because they read `.github/copilot-instructions.md` and `AGENTS.md` from the project. |
| `--capture-mode <strict\|balanced>` | `strict`     | `strict` keeps capture conservative. `balanced` lets the agent save more borderline-but-useful lessons.                                                                                                                                                                                                                                                                                                              |
| `--starter-pack`                    | off          | Install 15 curated example lessons so reviews and memory have content from day one. Also offered interactively. Re-running is a no-op if the pack is already installed.                                                                                                                                                                                                                                              |
| `--session-start-hook`              | off          | Also wire the Claude Code session-start hook (see `fixmind hooks`). Also offered interactively when Claude is configured.                                                                                                                                                                                                                                                                                            |
| `--dry-run`                         | off          | Print what would change without writing anything.                                                                                                                                                                                                                                                                                                                                                                    |

If no supported client is found and you do not pass `--client`, Fixmind prints a generic MCP server config you can paste into any other stdio-compatible client.

### `fixmind settings`

```bash
fixmind settings
fixmind settings --capture-mode balanced
fixmind settings --daily-limit 30
```

| Flag                                | Default       | Meaning                                                                                                                                 |
| ----------------------------------- | ------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| `--capture-mode <strict\|balanced>` | current value | Updates the local capture mode without re-running setup. `strict` is the default; `balanced` captures more borderline-but-useful fixes. |
| `--daily-limit <1-500>`             | `20`          | How many lessons `fixmind review` and the dashboard's Practice give you each day. You can also change it in the dashboard's Settings.   |

After changing the mode, restart your AI client so it picks up the updated MCP instructions.

### `fixmind memory`

```bash
fixmind memory
fixmind memory hydration
fixmind memory stale closure --limit 3
```

Returns the small set of reviewed, active lessons that are most relevant to the query. This is the memory view the agent uses when it wants to reuse a past lesson as guidance instead of just keeping history.

### `fixmind mcp`

Starts the MCP server on stdio. You usually do not run this yourself - the AI client you configured with `fixmind setup` launches it for you.

## Session injection

### `fixmind inject`

```bash
fixmind inject
fixmind inject --limit 3
```

Prints the most relevant reviewed lessons for the current project as a short markdown block. Lessons saved in this repository come first; if none match, the top reviewed lessons overall are listed instead. With no reviewed lessons yet it prints nothing.

| Flag          | Default | Meaning                      |
| ------------- | ------- | ---------------------------- |
| `--limit <n>` | `5`     | How many lessons to include. |

### `fixmind hooks <claude|cursor>`

```bash
fixmind hooks claude
fixmind hooks claude --scope project
fixmind hooks cursor
```

Wires lesson recall into the client so it happens automatically instead of only when the agent asks.

- `claude`: adds a `SessionStart` hook to `.claude/settings.json` (user or project scope) that runs `fixmind inject` when a session starts. Claude Code adds the command's output to the session context, so the lessons are in view before the first change.
- `cursor`: writes a `.cursor/rules/fixmind-memory.mdc` rule (project scope by default) reminding the agent to call the fixmind `memory` tool at task start.

Both are idempotent and safe to re-run. Settings files get a `.backup` copy before the first edit.

| Flag                      | Default                                 | Meaning                            |
| ------------------------- | --------------------------------------- | ---------------------------------- |
| `--scope <user\|project>` | `user` for claude, `project` for cursor | Where to install the hook or rule. |

## Reviewing

### `fixmind review`

```bash
fixmind review
fixmind review --all
fixmind review --spread
```

Interactive. Walks through the lessons that are currently due, oldest first, one at a time. It shows the problem and takeaway, asks each question, shows the expected answer after you respond (or type `skip`), then asks how well you understood it (`understood` / `partial` / `copied_blindly`). Requires a real terminal (TTY) - see [Lesson Schema](lesson-schema.md#spaced-repetition) for how your answer changes the next review date.

A session stops at your daily limit (`fixmind settings --daily-limit`, 20 by default). Reviews from the dashboard count toward the same limit on this device.

| Flag       | Meaning                                                                                                                                                     |
| ---------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `--all`    | Ignore the daily limit and review everything that's due.                                                                                                    |
| `--spread` | Don't review. Keep today's share of overdue lessons due and reschedule the rest over the coming days, at the daily limit per day. Works without a terminal. |

## Dashboard

### `fixmind dashboard`

```bash
fixmind dashboard
fixmind dashboard --port 8080
fixmind dashboard --no-open
```

Opens the visual dashboard on `127.0.0.1` only. `--port <n>` picks the port (default `4317`); `--no-open` skips auto-opening the browser.

| Page     | What it is for                                                                                                                                  |
| -------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| Home     | Find a lesson by search or filters. Active filters show as removable tags and stay in the URL, so they survive opening a lesson and going back. |
| Lesson   | Read one lesson as an article, with an "On this page" list for jumping between sections.                                                        |
| Practice | Answer questions from lessons that are due: mixed, multiple choice, or free response.                                                           |
| Stats    | See lessons per week, the patterns to work on, and the topics you keep running into.                                                            |
| Settings | Set up or check sync, export your lessons, or delete all data.                                                                                  |

Each run creates a new access key and prints a link that contains it (`http://127.0.0.1:4317/#token=…`). Open the dashboard from that link: its data API answers only requests that carry the key, so other programs on your machine can't read your lessons through it. A browser tab opened without the key shows an "Unauthorized" error, and restarting the dashboard invalidates links from earlier runs. With `--no-open`, copy the printed link into your browser.

## Browsing lessons

### `fixmind list`

```bash
fixmind list
fixmind list --limit 5
fixmind list --include-superseded
```

| Flag                   | Default | Meaning                                                |
| ---------------------- | ------- | ------------------------------------------------------ |
| `--limit <n>`          | 20      | Most recent lessons to show.                           |
| `--include-superseded` | off     | Include lessons marked superseded (hidden by default). |

### `fixmind search <query>`

```bash
fixmind search "hydration"
fixmind search "hydration" --include-superseded
```

Matches title, problem, root cause, fix summary, takeaway, mistake pattern, concepts, and tags.

### `fixmind stats`

Prints two tables: how often each concept shows up, and how often each mistake pattern shows up. No flags.

### `fixmind insights`

```bash
fixmind insights
fixmind insights --weekly
```

Summarizes the last 30 days of recent saves and reviews: top mistake patterns, concepts that are still marked as learning after review, and recurring files/tools. `--weekly` narrows the window to the last 7 days and appends the current due-review count. Starter lessons are excluded.

| Flag       | Default | Meaning                                           |
| ---------- | ------- | ------------------------------------------------- |
| `--weekly` | off     | Report on the last 7 days instead of the last 30. |

### `fixmind status`

One line: how many lessons are due for review right now, or that none are. Useful for shells or prompts that want a quick due-count check. No flags.

### `fixmind diagnose` (alias: `fixmind diagnostics`)

Explains the most likely local reasons a lesson did not save. It checks whether the current directory is inside a Git repo, whether the working tree has changes to mine, whether Fixmind instructions are present in the current user or project scope, and whether Claude Code appears to allow the `mcp__fixmind__save_lesson` permission entry.

```bash
fixmind diagnose
fixmind diagnostics
```

## Capturing lessons

### `fixmind save-manual` (alias: `fixmind save`)

Interactive prompts for every field, for logging a lesson yourself without going through an agent. Every field also has a flag, so you can script it non-interactively too:

In interactive mode, `fixmind save-manual` starts with a template picker for common bug shapes: architecture boundary mistakes, stale state, async timing, off-by-one, and null-guard cases. When Git is available, Fixmind also seeds `files-changed` and `code-example` from the current diff. Pick **Blank** if you want to start from scratch.

```bash
fixmind save-manual \
  --title "Keep server and client renders identical" \
  --problem "Theme label flashed on load" \
  --mistake "Read localStorage during the initial render" \
  --root-cause "Server has no access to localStorage" \
  --fix-summary "Render a stable default, then sync in useEffect" \
  --takeaway "Keep server and first client render identical" \
  --when-not-applicable "Doesn't apply to client-only components" \
  --concepts "Next.js hydration" \
  --review-question "What must be true about the first render?" \
  --expected-answer "It must match the server's output exactly"
```

| Flag                                                                                                                      | Notes                                                                                                                                                                                                                             |
| ------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `--title`, `--problem`, `--mistake`, `--root-cause`, `--fix-summary`, `--takeaway`, `--when-not-applicable`, `--concepts` | Required fields - see [Lesson Schema](lesson-schema.md).                                                                                                                                                                          |
| `--context`, `--concept-explanation`, `--how-to-spot`, `--related-pitfalls`                                               | The article sections: the situation in general terms, how the underlying mechanism works, how to recognize the bug next time, and other forms of the same mistake. Optional on the CLI; required when an agent saves through MCP. |
| `--original-prompt`                                                                                                       | What you originally asked for.                                                                                                                                                                                                    |
| `--mistake-pattern`                                                                                                       | Short reusable category, e.g. "Stale closure".                                                                                                                                                                                    |
| `--concepts`, `--files-changed`, `--tags`                                                                                 | Comma-separated lists. When Git is available, `--files-changed` is seeded from the current diff if omitted, and the interactive prompts may prefill `mistake-pattern`, `concepts`, and `code-example` from the same diff.         |
| `--code-example`, `--bad-code-example`, `--good-code-example`, `--code-explanation`                                       | Code comparison.                                                                                                                                                                                                                  |
| `--practice-task`                                                                                                         | A small exercise to apply the concept.                                                                                                                                                                                            |
| `--review-question`, `--expected-answer`                                                                                  | One recall question (required).                                                                                                                                                                                                   |
| `--tool`                                                                                                                  | Defaults to `manual`.                                                                                                                                                                                                             |
| `--understanding`                                                                                                         | `understood` \| `partial` \| `copied_blindly` \| `unknown` (default).                                                                                                                                                             |

Any field's flag can be omitted in an interactive terminal - you'll be prompted instead. Outside a terminal (for example, when piped into a script), omitted fields fall back to empty and required ones will fail validation.

### `fixmind save-ai-summary` (alias: `fixmind save-from-summary`)

Pipes a JSON lesson payload - the same shape the MCP tool accepts - into storage, for scripts and integrations that are not live MCP clients.

```bash
fixmind save-ai-summary --file lesson.json
cat lesson.json | fixmind save-ai-summary
```

Rejects the input with a list of reasons if it does not meet the same quality bar the MCP tool enforces (see [Lesson Schema](lesson-schema.md#quality-gate)).

## Editing

### `fixmind edit <id>`

```bash
fixmind edit 8d7571ed --title "New title"
fixmind edit 8d7571ed --understanding understood
```

Accepts the same field flags as `save-manual`, except `--review-question`, `--expected-answer`, `--original-prompt`, and `--tool` (those aren't editable this way). `<id>` can be the full id or any unique prefix shown by `fixmind list`. In an interactive terminal, omitted fields prompt with the current value pre-filled; non-interactively, omitted fields are left unchanged.

### `fixmind delete <id>`

```bash
fixmind delete 8d7571ed
fixmind delete 8d7571ed --yes
```

Asks for confirmation interactively. Outside a terminal, requires `--yes` (or `-y`) or it refuses to delete. Permanent - there's no undo beyond restoring from an export. With sync on, the lesson is also deleted on your other devices at their next sync. A deletion made while sync is off is sent once you sign in.

### `fixmind supersede <oldId> <newId>`

```bash
fixmind supersede 8d7571ed a3f9c021 --reason "The first fix didn't handle the SSR case"
```

Marks `oldId` as superseded by `newId` - linked, not deleted. Superseded lessons drop out of `list`, `search`, and `review` by default (pass `--include-superseded` to see them), but stay in your history with a link to the corrected lesson. Use this when a fix turned out to be wrong or incomplete, not for simple rewording.

## Sync (Pro)

Sync is an optional Pro feature for keeping the same lessons on more than one machine. See [Sync setup](sync-setup.md) for the user flow and what to expect after you sign in.

### `fixmind login`

```bash
fixmind login
fixmind login --password-login --email you@example.com --password ... --passphrase ...
```

By default this opens your browser to sign in. Pass `--password-login` to use email/password instead. Either way it stores a session locally at `~/.fixmind/sync.json` and asks for an encryption passphrase. Fixmind encrypts lesson content on your machine before it ever leaves the device, so use the **same passphrase on every machine**. When you sign in again on a machine that still has your saved key, such as after the session expires, Fixmind reuses the key and does not ask for the passphrase. `fixmind logout` removes the saved key. Fixmind cannot recover a forgotten passphrase, but you can [change it](#fixmind-sync-change-passphrase) from a device that still syncs.

`fixmind login` succeeds and saves your session even without an active Pro/Team plan - it just tells you sync isn't active yet. That way subscribing later only requires `fixmind sync push`, not a second sign-in.

| Flag                    | Default                      | Meaning                                                                      |
| ----------------------- | ---------------------------- | ---------------------------------------------------------------------------- |
| `--url <url>`           | `$FIXMIND_SUPABASE_URL`      | Sync service URL.                                                            |
| `--key <key>`           | `$FIXMIND_SUPABASE_ANON_KEY` | Sync service public key.                                                     |
| `--passphrase`          | prompted                     | Required outside an interactive terminal.                                    |
| `--password-login`      | off                          | Use email/password instead of the browser sign-in flow.                      |
| `--email`, `--password` | prompted                     | Only used with `--password-login`; required outside an interactive terminal. |

### `fixmind sync push`

Encrypts and uploads every lesson changed since the last push. It pulls first, so an older copy on this device does not overwrite a newer edit from another one.

### `fixmind sync pull`

Downloads and decrypts lessons changed on other machines since the last pull, then applies them locally. If a lesson was also edited locally, the newer `updatedAt` wins - the local edit is kept even if an older remote version arrives.

### Automatic sync

If you're logged in (`fixmind login` has been run), two things happen without needing the explicit commands above:

- Saving a lesson - via `fixmind save`, `fixmind save-from-summary`, or the AI agent's `save_lesson` MCP tool call - automatically pushes it.
- Opening `fixmind dashboard` automatically pulls lessons synced from other machines. The dashboard opens right away and the pull runs in the background.

Both are best-effort: a failed auto-push or auto-pull (offline, timeout) logs a one-line warning but never blocks the save or the dashboard from loading. If you're not logged in, neither does anything.

### `fixmind sync status`

Prints whether you're logged in, and the last push/pull times.

### `fixmind sync change-passphrase`

Sets a new sync passphrase without needing the old one. Run it on a device that still syncs. It asks you to sign in again, encrypts every synced lesson with the new passphrase, and switches over only when all of them are uploaded. If it stops halfway, the old passphrase keeps working.

Your other devices are signed out. Run `fixmind login` on each and enter the new passphrase. Lessons already saved on those devices stay there.

### `fixmind sync reset`

For when you forgot the passphrase and no device still syncs. It replaces everything on the sync server with the lessons on this device, under a new passphrase. Lessons that exist only on the server are lost. Your other devices upload their own lessons when you log in on them, so a lesson you deleted earlier can come back if one of them still has it.

It asks for confirmation first. Both commands accept the same sign-in flags as `fixmind login`; outside an interactive terminal, pass `--passphrase`, and `--yes` for `reset`.

### `fixmind logout`

Removes the local session at `~/.fixmind/sync.json`. It does not delete anything from the sync service.

## Backup and export

### `fixmind export`

```bash
fixmind export --format json
fixmind export --format md --output lessons.md
fixmind export --format anki --output deck.txt
fixmind export --id 8d7571ed --format md
```

| Flag                        | Default     | Meaning                                                                                                                                                                                                 |
| --------------------------- | ----------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `--format <json\|md\|anki>` | `json`      | Output format. `anki` writes a tab-separated text file Anki can import directly: one note per review question (front), the expected answer plus the lesson's takeaway (back), and concept/pattern tags. |
| `--output <file>`           | stdout      | Write to a file instead of printing.                                                                                                                                                                    |
| `--id <id>`                 | all lessons | Export a single lesson instead of the whole library.                                                                                                                                                    |

You can also export from the dashboard (`fixmind dashboard` -> Settings -> Backup and export) if you want a point-and-click download.
