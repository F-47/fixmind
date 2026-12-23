# Changelog

All notable changes to the `fixmind` package are documented here. Format follows [Keep a Changelog](https://keepachangelog.com/en/1.0.0/).

## [Unreleased]

## [1.0.36]

### Added

- A daily review limit, 20 lessons by default. Change it in the dashboard's Settings or with `fixmind settings --daily-limit <n>`. Practice and `fixmind review` stop at the limit, and you can keep going if you want more.
- When many lessons are overdue, the dashboard home page can spread them over the next few days so each day stays at your limit. `fixmind review --spread` does the same from the terminal.
- Repeat detection: a new lesson with the same mistake pattern as earlier ones is marked as a repeat. Your agent tells you when it saves one, the earlier lessons come back up for review, and the lesson page links to them.

### Changed

- Git autofill no longer guesses a mistake pattern or concepts from keywords in the diff. It often guessed wrong, for example labelling any change to `window.` code "Hydration timing". Agents now always provide the concepts themselves. Lessons with an old guessed pattern are left out of repeat detection.
- The delete confirmation explains what deleting removes, including from your other synced devices.

### Fixed

- The dashboard's Practice page froze for up to a few minutes when hundreds of lessons were due.
- The "Show" button next to the due-lessons heading sits on the same line as the heading text.

## [1.0.35]

### Changed

- Every text field in a lesson now has a length limit: 200 characters for titles, 2,000 for most text and 3,000 for each code example. Lessons that are already longer stay as they are and can still be edited.
- The sync panel in Settings is shorter: it shows the status, your account and the last sync, and a problem only when there is one.

## [1.0.34]

### Added

- `fixmind sync change-passphrase` sets a new sync passphrase from a device that still syncs, without the old one. It asks for a fresh sign-in, keeps the old passphrase working until every lesson is uploaded again, and signs out your other devices.
- `fixmind sync reset` replaces the server's copy with this device's lessons under a new passphrase, for when no device can sync any more.

### Changed

- The dashboard has a new layout: Home is for finding lessons, and Stats and Settings have their own pages. Lessons are split into panels with an "On this page" list for jumping between sections.
- Home shows the active filters as removable tags and keeps them in the URL, so they survive opening a lesson and going back.
- Settings explains how to set up sync, and shows the login command when the session has expired.
- Saving a lesson no longer stores the full Git diff of the project. Fixmind still reads it to fill in missing details. New lessons are much smaller, sync faster and no longer carry unrelated project code. Lessons saved earlier keep their diff.

### Fixed

- Sync no longer signs you out about an hour after it runs. A background timer renewed the sign-in token without saving the new one, so the next sync was rejected.
- Signing in with GitHub again after a session expires no longer asks for the sync passphrase when the key saved on this device still matches the account.
- Large lesson collections upload in small batches, so a first sync no longer fails with `statement timeout`. The first upload after login is no longer cut off after 10 seconds.
- Sync checks the server for newer lessons before every upload, including at login. An older copy on one device no longer overwrites a newer edit from another.
- Pulling no longer downloads lessons this device already has.
- The sync server ignores an upload that is older than the version it already has.
- Multiple-choice practice only shows multiple-choice questions, instead of quietly switching to free response.

## [1.0.33]

### Security

- Sync skips older deletion markers that do not contain an encrypted deletion time. These deletions will not automatically reach other devices, so check affected lessons and delete them again if needed.
- `save_lesson` no longer runs anything a repository supplies. It reads the diff without loading the repository's Git config or hooks, and on Windows it no longer runs a `git.exe` placed in the project folder.
- `fixmind setup` no longer runs a program placed in the project folder under a client's name on Windows, and it refuses to write through a symbolic link that leaves the project. Links inside the project, such as `CLAUDE.md` to `AGENTS.md`, still work.
- Desktop: the dashboard gets a new access key each time it starts, and the app stops sending the key once its server exits.

### Changed

- Uncommitted changes inside Git submodules are no longer listed in a lesson's changed files.

### Fixed

- A stray request to the GitHub sign-in callback no longer cancels the login.

## [1.0.32]

### Security

- Pulled deletes are checked: a delete from the sync server is applied only if it decrypts with your sync key and names the same lesson, so the server can no longer delete your local lessons. New deletes also seal their time inside the encryption.
- Opening the login page or the dashboard no longer goes through a shell, so a crafted URL can't run commands, and only `http` and `https` links are opened.
- `save_lesson` runs git with the target repository's fsmonitor, external diff and textconv commands turned off, and only in the project folder the agent names.
- Lesson tag links must be `http` or `https`; the dashboard shows any other link as plain text.
- Logout now also ends the session on the sync server.
- Desktop: window permissions are granted only to the dashboard's own port, and the app trusts only its own server's ready signal.

- `fixmind dashboard` now protects its data API with a per-run access key, as the desktop app already did. The CLI prints and opens a link that carries the key in the URL fragment, which the browser never sends to the server. The dashboard keeps the key for that tab and sends it with every request. Other programs on your machine can no longer read or change your lessons through the dashboard port. A tab opened without the link shows "Unauthorized", so reopen the dashboard from the link printed in your terminal.

### Changed

- **Sync needs the server update deployed first:** pulls now use a timestamp set by the sync server, so this version can't pull from a server without it.
- The dashboard opens before the startup sync pull finishes, so a slow network no longer delays it.
- Sync status in the dashboard and `fixmind sync status` now gives one state with its reason and next step, including why a plan check failed. The always-empty conflict count is gone.
- `fixmind setup` writes Codex's user-level instructions to `~/.codex/AGENTS.md`, where Codex reads them. Run setup again to move them; the old `~/AGENTS.md` is left in place. Cursor has no user-level rules file, so setup no longer pretends to write one.

### Fixed

- Sync keeps working past the first hour after login: refreshed sign-in tokens are now saved.
- Edits pushed late by another device, or from a device with a wrong clock, are no longer skipped by pulls.
- A wrong password at login shows "wrong email or password" instead of creating a new account, and network errors show as themselves.
- Subscribing turns on auto-sync at the next sync, without logging in again.
- One lesson that can't be decrypted no longer blocks every later pull; it's skipped and counted.
- An expired session always says to log in again, including from push and pull.
- Non-interactive GitHub login no longer exits before the browser returns.
- Two sync operations in one process no longer run at once, so they can't log each other out.
- `-h` after a command shows help instead of running the command.
- Cancelling a setup prompt cancels setup; one client's broken config no longer stops setup for the others; and a broken `config.json` is never overwritten.
- `fixmind list` shows the full number of lessons asked for when some are superseded.
- Backups use `VACUUM INTO`, so they're consistent while the database is in use.
- Dashboard: Practice again starts a real new session, lesson cards can be deleted by keyboard, deleting the last lesson on a page no longer shows an empty page, and reset, export and save failures are shown.
- Desktop: the app recovers when its dashboard server crashes, Retry can't start two servers, and restarting stops the old server.
- Saving a lesson no longer fails as a "UI-only change" just because its text uses one styling word in another sense, such as "coding style" or "timestamp suffix style". A lesson is treated as a styling tweak only when it names at least two different styling terms, or one styling term alongside styling code in its examples. Symptoms described as lost, overwritten, wiped, or corrupted data now count as a behavior change.

## [1.0.31]

### Security

- `cross-spawn` 7.1.2 fixes command-injection and argument-injection issues on Windows. It ships through the MCP SDK.
- The local dashboard API no longer returns stringified non-Error exceptions, which could include stack traces; it answers "Unexpected error." instead.
- Desktop: `tauri-plugin-updater` 2.14.1 replaces the vulnerable `zip` 4.x (including a critical archive-cloaking file-overwrite issue) with `zip` 9, and `rustls` 0.23.46 fixes TLS secrets leaking through debug formatting. Tauri moves to 2.13, which also brings `glib` 0.22 and clears its unsound-iterator advisory on Linux.

### Added

- Deleted lessons now sync. Deleting a lesson, from the CLI or the dashboard, removes it from your other devices at their next sync, and a fresh device no longer downloads lessons you deleted. If a delete on one device and an edit on another conflict, the later one wins. Deletions made while sync is off are sent once you sign in.
- **Upgrade note:** deletions made before this version left no record, so those lessons can still come back on a new device or after a fresh sign-in. Delete them again after upgrading and the deletion will sync.

### Changed

- Reset all data in the dashboard now deletes your lessons on all your synced devices, not just this one. The confirmation dialog says so.
- Edits, reviews, and supersedes now push to sync without waiting for the next save or dashboard start. CLI commands push once before they exit, and the MCP server and dashboard push about two seconds after the first change, batching any changes made in that window.
- `fixmind edit` rejects an edit that would leave a required field empty, including the takeaway and "when this doesn't apply", instead of storing it blank. Length limits and the line-break check on code examples apply only to the fields you change, so older lessons can still be edited.
- In `fixmind review`, an empty answer now counts as skipped, as it already did in the dashboard.
- Saving a lesson that supersedes another happens in one step: both changes are saved, or neither.
- Dependency updates: `@clack/prompts` 1.9, `@supabase/supabase-js` 2.119, React 19.3, `lucide-react` 1.82, Tailwind CSS 4.3.5, and Biome 2.6 (which now also formats Markdown tables); desktop `tauri-plugin-notification` 2.7, `tauri-plugin-shell` 2.6, and `serde_json` 1.0.154.

### Fixed

- Cancelling a CLI prompt with Ctrl+C no longer skips the sync push: reviews finished before the cancel are still pushed.
- After a successful auto-sync push, the CLI no longer stays open for up to 10 seconds waiting on a leftover timeout.
- An unreadable sync config no longer fails the command that saved a lesson: auto-sync prints a warning instead, and the 10-second limit now also covers the sign-in and entitlement check.
- Auto-sync now warns when the sync service can't be checked, for example on a network error or a server error during the session or subscription check. Previously it skipped the sync silently, as if you were signed out. A signed-out user or an inactive subscription still skips quietly.
- The dashboard starts even when the sync config is unreadable. Auto-pull and auto-push warn and skip, and auto-pull's 10-second limit also covers its sign-in and entitlement check.

## [1.0.30]

### Added

- Dashboard-native desktop update flow: a "Check updates" navbar button (desktop shell only) opens an app-update modal with live download progress, install-and-restart, and a Later option, replacing the unreachable splash-card updater UI.
- Desktop update diagnostics: every update check, download milestone, and failure is now recorded in the desktop log (`updater_log` command plus a startup line logging the configured updater endpoints).
- Article-style lessons. Lessons gain four teaching sections — context, concept explanation, how to spot it, and related pitfalls — so a lesson still teaches the idea weeks later, after the project details are forgotten. The MCP `save_lesson` tool requires the first three, `fixmind save` and `fixmind edit` accept `--context`, `--concept-explanation`, `--how-to-spot`, and `--related-pitfalls`, and Markdown export includes them. Search, memory ranking, and the dashboard filter cover the new sections.
- New lesson quality warnings flag project file paths, one-line concept explanations, missing teaching sections, and overly long code examples.
- FAQ and sync setup docs explain how to manage or cancel a Pro subscription.

### Changed

- The dashboard renders lessons as an article, with project-specific details in a collapsed section. Review mode keeps the takeaway, fix, and how-to-spot sections hidden until you reveal the answer.
- The 15 starter lessons are rewritten in the article format.
- The review result picker uses the same styled dropdown as the dashboard filters.
- Lesson sync now carries cleared teaching sections, so clearing a section on one device clears it everywhere. Lessons re-pushed by an older client that doesn't know the sections keep the stored values.
- The lessons database migrates to add the teaching sections and rebuild the search index. SQLite builds without FTS5 now migrate cleanly and fall back to plain search.

### Fixed

- Removed the splash update UI that was destroyed by the dashboard navigation and the "Check for updates" entry point users never saw on healthy boots.
- The "mutable default" starter lesson described Python semantics as JavaScript.
- Search terms containing `%` or `_` are matched literally instead of as wildcards.
- Pulled lessons are shape-checked; malformed rows are skipped and reported instead of breaking the pull.
- Long hyphenated text no longer makes lesson validation slow down quadratically.
- "Relevant memory found" no longer flags unrelated lessons that only share the same AI tool and common words; a match now needs a shared mistake pattern, file, concept, or tag.
- The "Key difference" note under code examples renders Markdown instead of showing raw backticks.
- The memory panel reads "1 prior lesson matches" instead of "1 prior lesson match".

### Security

- The local dashboard API rejects requests whose `Host` is not `127.0.0.1` or `localhost`, closing DNS-rebinding reads. Same-origin `localhost` writes are still accepted.
- New sync accounts derive their key with stronger scrypt settings (N=2^17) stored alongside the salt, and require a 12-character passphrase (counted in characters). Existing accounts keep their current key. Server-supplied scrypt settings are capped.
- Encrypted sync payloads must carry a full 16-byte AES-GCM auth tag and a well-formed IV; truncated tags are rejected.
- The data directory is created with owner-only permissions (0700), and `sync.json`, which holds the derived key, is written 0600.
- Images in lesson Markdown render as alt text instead of loading remote URLs in the dashboard.
- The four teaching sections have length caps in the MCP schema and in lesson validation.
- Dependencies updated: `@modelcontextprotocol/sdk` 1.32.2 and `zod` 4.6.7; `npm audit` reports no vulnerabilities.

## [1.0.29]

- Cleared the monorepo's Biome warning debt and restored the affected lint rules to error severity.

### Added

- `fixmind inject` and `fixmind hooks <claude|cursor>`: recall lessons automatically at session start instead of only when the agent asks. Claude Code sessions receive the current project's most relevant reviewed lessons as context; Cursor gets a memory rule. Both are offered during `fixmind setup` and can be installed any time.
- `fixmind export --format anki`: every review question becomes an Anki-importable note (question on the front, expected answer plus the takeaway on the back, concepts and mistake pattern as tags).
- `fixmind insights --weekly` plus a dashboard "This week" card summarizing the last 7 days of lessons, top patterns, and concepts still being learned.
- The desktop app now sends an OS notification when lessons become due for review while it is running.
- `fixmind setup --starter-pack`: 15 curated example lessons, tagged `fixmind-starter` and excluded from stats and insights, so reviews and memory have content from day one.

### Changed

- Windows releases now require Tauri-signed update artifacts but defer paid Authenticode publisher signing; installers can show Windows Unknown publisher or SmartScreen warnings until publisher signing is added.
- The dashboard API now answers unchanged lesson requests with an HTTP 304, so reopening or refreshing the dashboard skips rebuilding and re-downloading the lesson list (about 130x faster with no transfer on a 5,000-lesson history). The endpoint also accepts `?limit=` and `?offset=` to page through lessons.
- Review scheduling is now adaptive. Each lesson tracks an SM-2-style ease factor, so lessons you consistently understand stretch toward the 60-day ceiling faster, while a shaky or blind-copied lesson resurfaces after 1 day and climbs back slowly. Existing lessons keep their current position in the schedule when the database migrates.
- Saving a lesson no longer waits for encrypted sync. The MCP `save_lesson` tool and the dashboard schedule a debounced background push, and CLI saves hand the push to a detached background process, so saves return as soon as the lesson is stored locally. Pending lessons upload on the next save, dashboard open, or `fixmind sync push`, and failures still surface in `fixmind sync status` and the dashboard sync panel.
- `fixmind search`, the dashboard search API, and MCP memory retrieval are now backed by an SQLite FTS5 trigram index instead of a full table scan. Results and ranking are unchanged, and short queries keep the previous behavior.
- The lessons database migrates itself on startup. Existing databases are copied to `lessons.db.bak` before the first migration runs.
- The MCP `memory` tool's default listing (no query) now uses an indexed query, making it roughly an order of magnitude faster on large lesson histories.

### Fixed

- Packaged desktop builds now provide a valid empty updater configuration until release CI injects the production endpoint and public key, preventing startup failure in locally built installers.
- The MCP server now reports the installed `fixmind` package version instead of a hardcoded placeholder, so MCP clients see the real version.

## [1.0.26]

### Added

- `fixmind diagnose` / `fixmind diagnostics`, a read-only command that explains likely local blockers when a lesson did not save, including Git diff state, setup markers, and Claude save permissions.
- `fixmind insights`, a read-only command that surfaces the last 30 days of mistake patterns, fragile concepts, and recurring files/tools.
- The dashboard now has a dedicated review inbox for due lessons, so the next action is visible immediately instead of being buried in the full lesson list.
- The dashboard now adds Practice mode for due lessons, with free response, MCQ, and mixed drills.
- The dashboard now adds lesson search and advanced filters, including learning state, understanding level, status, client, concept, mistake pattern, file, and date filters.
- The dashboard lesson page now warns about the most relevant prior lesson before you review the current one, with a short explanation of why it matched.
- The dashboard now shows structured lesson-quality feedback with field-level hints for weak lessons and optional autofill suggestions when the next attempt could be improved.
- The dashboard and MCP now share reusable lesson templates for common bug shapes: architecture boundary, stale state, async timing, off-by-one, and null guard.

### Changed

- Memory ranking now returns ranked lessons with matched fields, matched terms, and a short "why this matched" explanation for each result.
- Memory match metadata now uses a closed `MemoryMatchField` union instead of loose strings, which keeps typoed field names out of relevance explanations.
- Added best-effort Git autofill for `fixmind save-manual` and the MCP `save_lesson` path, including template seeding plus diff-based `filesChanged`, `mistakePattern`, `concepts`, and `codeExample` inference when available.
- Updated the CLI, README, and MCP docs to describe the new autofill behavior accurately.
- Kept due lessons in the main dashboard flow but limited the preview so the progress section appears sooner and the page scrolls less.
- The dashboard advanced filters now stay user-controlled, so Clear filters resets the values and closes the accordion instead of forcing it open.
- The Model filter now uses the same interactive select as the other advanced filters, and the empty review inbox no longer takes up space when there are no due lessons.
- The dashboard now loads the full local lesson corpus once and filters it in-app for faster client-side searching and filtering.

### Fixed

- Proactive memory warnings now compare lessons using mistake pattern, changed files, concepts, tags, tool, and overlapping terms while excluding the current and inactive lessons, so the panel does not self-match.
- Practice mode now prefers believable distractors from similar lessons and falls back to free response when it cannot build a strong multiple-choice question.
- Practice analytics now record why a question was accepted or downgraded, which makes weak questions easier to debug and improve later.

## [1.0.25]

### Changed

- Republished the existing `1.0.24` release under a new package version after npm rejected the old version number.

## [1.0.24]

### Changed

- The MCP `memory` tool now returns structured match reasons alongside each lesson, so the agent can see why a lesson ranked highly instead of treating retrieval as a black box.
- Memory ranking now prefers stronger signals like title and pattern matches, and the CLI/dashboard output explains which fields matched.
- The dashboard now shows a dedicated review inbox for due lessons, so the next action is visible immediately instead of being buried in the general lesson list.
- The single lesson page now has an explicit back button to return to the dashboard, instead of relying on browser history.

### Fixed

- Memory match metadata now uses a closed `MemoryMatchField` union instead of `string[]`, which prevents typoed or invalid field names from slipping into relevance explanations.

## [1.0.23]

### Added

- The local dashboard now renders Markdown in lesson prose and review questions, including inline code, headings, lists, links, blockquotes, and fenced code blocks.

### Changed

- Lessons about package, runtime, build, or deployment failures now require the underlying architectural boundary: where code runs, what can enter the client bundle, and the supported interface between systems.

### Changed

- `fixmind setup` now defaults to strict capture mode, and `fixmind settings` lets users switch to balanced capture mode later without re-running setup.
- The MCP server now reads capture mode from local config so the agent can be more or less aggressive about saving borderline-but-useful lessons.
- Added `fixmind memory` plus an MCP `memory` tool so the agent can retrieve reviewed lessons and reuse them as guidance in new tasks.

## [1.0.22]

### Fixed

- The global `fixmind` launcher now runs correctly through npm shims, so `fixmind -v` and `fixmind setup` no longer silently exit after a global install.

## [1.0.21]

### Fixed

- Removed the experimental browser-to-account session handoff and kept CLI sync login separate from website account sign-in.
- Clarified the account and CLI copy so the website manages plan status while `npx fixmind login` handles encrypted sync on a device.
- Raised the minimum Node requirement to 22.13 and added a launcher guard so older Node versions show a clear upgrade message instead of crashing on `node:sqlite`.

## [1.0.20]

### Changed

- The CLI login prompt now says `Waiting for authentication...` and prints the Fixmind account URL explicitly, which makes the browser-first flow feel closer to a device login wait state.

## [1.0.19]

### Changed

- The CLI login flow now opens the Fixmind website first and waits for the browser session to hand back tokens through a localhost callback, which matches the browser-first auth pattern users expect.

## [1.0.18]

### Fixed

- The CLI login callback now does a full same-origin reload to `/account` after applying the Supabase session, so the account page reads the persisted session instead of inheriting a transient SPA state.

## [1.0.17]

### Fixed

- The CLI login now retries in the same terminal when the sync passphrase is wrong instead of exiting immediately.
- The website account handoff now uses a dedicated callback route before showing the account page, which avoids flashing the sign-in form while the CLI session is being applied.

## [1.0.16]

### Fixed

- The CLI login handoff now points to the canonical `www.fixmind.dev` account page, and the website waits for the redirect session to hydrate before falling back to the sign-in form.

## [1.0.15]

### Fixed

- The CLI login now opens the website account page with the active session, and the account page can hydrate that session from the URL hash so it no longer asks you to log in again.

## [1.0.14]

### Fixed

- The sync passphrase prompt now warns and asks again when it is left blank instead of exiting the login flow.

## [1.0.13]

### Fixed

- `fixmind setup` no longer exits when a prompt is cancelled, and the login branch now starts in a fresh CLI process so the passphrase prompt is clean.

## [1.0.12]

### Changed

- `npx fixmind setup` is now the primary onboarding path, and setup asks whether you want to open the dashboard or sign in before it does anything else.
- The dashboard no longer nags logged-out or free users to visit the account page; it stays local-first and only shows last sync when encrypted sync is active.
- The GitHub login success page now offers an account button after sign-in.

## [1.0.11]

### Fixed

- `fixmind -v` now reads the installed package version instead of printing a stale hardcoded value.

## [1.0.10]

### Fixed

- Homepage and account copy now explain that `npx fixmind setup` does not install a persistent CLI, and show the global install step for `fixmind login` and sync commands.

## [1.0.9]

### Fixed

- Dashboard sync status now validates the live session and shows a re-login prompt when the saved refresh token is no longer valid.
- CLI sync status now reports an expired session separately from a never-logged-in state.

## [1.0.8]

### Fixed

- Dashboard now uses a plain account link and no longer depends on a React Router provider.
- Removed external Google Fonts loading so the dashboard and website work under the local CSP.

## [1.0.7]

### Fixed

- Sync login now rejects blank encryption passphrases before key setup.
- Dashboard now shows a small sync-off banner for free or logged-out users instead of a heavy login lecture.

## [1.0.6]

### Added

- React Router-based website navigation and cleaner route resets.
- A simpler Windows-friendly setup command using `npx fixmind setup`.
- Account UX that separates local-only and synced Pro views more clearly.
- Jun 22 release logs:
  - `update account ui`
  - `account updated`
  - `fixed cli issue`
  - `updated package`
  - `fixed launcher issue and make lesson as page`

### Changed

- Account UI and account flow updates from the Jun 22 work.
- Launcher and lesson page updates from the Jun 22 work.

### Fixed

- CLI issue fixes from the Jun 22 work.

## [1.0.2]

Previous tracked baseline. Entries before this point were not tracked here; see `git log` for history.
