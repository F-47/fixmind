import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { startDashboard } from "../../src/dashboard.js";
import { validateLessonInput } from "../../src/lessons/index.js";
import { createLessonStore } from "../../src/storage/index.js";

export function saveHydrationLesson(
  store: ReturnType<typeof createLessonStore>,
  overrides: Record<string, unknown> = {},
) {
  return store.save(
    validateLessonInput({
      tool: "codex",
      title: "Hydration mismatch",
      problem: "Initial markup differed",
      mistake: "Read localStorage during render",
      rootCause: "Browser state was unavailable during SSR",
      fixSummary: "Load browser state after hydration",
      takeaway: "Keep server and browser output identical until hydration finishes.",
      mistakePattern: "Hydration timing",
      whenNotApplicable:
        "Does not apply to values that are identical on server and client, like static labels.",
      concepts: ["Next.js hydration"],
      badCodeExample: "const theme = localStorage.getItem('theme')",
      goodCodeExample: "useEffect(() => loadTheme(), [])",
      codeExplanation: "The fixed version reads browser-only state after hydration.",
      practiceTask: "Build a stable initial render.",
      reviewQuestions: [
        {
          question: "Why must initial renders match?",
          expectedAnswer: "Hydration reuses the server markup.",
        },
      ],
      nextReviewAt: "2020-01-01T00:00:00.000Z",
      ...overrides,
    }),
  );
}

export async function withDashboard(
  run: (context: {
    directory: string;
    store: ReturnType<typeof createLessonStore>;
    dashboardUrl: string;
    sessionToken: string;
    savedId: string;
  }) => Promise<void>,
  sessionToken?: string,
): Promise<void> {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), "fixmind-dashboard-"));
  const previousDataDir = process.env.FIXMIND_DATA_DIR;
  process.env.FIXMIND_DATA_DIR = directory;
  const store = createLessonStore(path.join(directory, "test.db"));
  const dashboard = await startDashboard({ port: 0, open: false, store, sessionToken });
  const originalFetch = globalThis.fetch;
  if (sessionToken === undefined) {
    globalThis.fetch = (input, init) => {
      const target = input instanceof Request ? input.url : String(input);
      if (!target.startsWith(`${dashboard.url}/api/`)) return originalFetch(input, init);
      const headers = new Headers(init?.headers);
      if (!headers.has("Authorization")) {
        headers.set("Authorization", `Bearer ${dashboard.sessionToken}`);
      }
      return originalFetch(input, { ...init, headers });
    };
  }

  try {
    const saved = saveHydrationLesson(store);
    await run({
      directory,
      store,
      dashboardUrl: dashboard.url,
      sessionToken: dashboard.sessionToken,
      savedId: saved.id,
    });
  } finally {
    globalThis.fetch = originalFetch;
    await dashboard.close();
    store.close();
    fs.rmSync(directory, { recursive: true, force: true });
    if (previousDataDir === undefined) delete process.env.FIXMIND_DATA_DIR;
    else process.env.FIXMIND_DATA_DIR = previousDataDir;
  }
}
