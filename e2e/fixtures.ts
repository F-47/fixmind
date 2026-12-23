import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { test as base, type Page } from "@playwright/test";

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const coreDist = path.join(root, "packages", "core", "dist");
const DAY_MS = 24 * 60 * 60 * 1000;

export interface SeedLesson {
  title: string;
  mistakePattern?: string;
  concepts?: string[];
  dueDaysAgo?: number;
  dueInDays?: number;
}

export interface Dashboard {
  url: string;
  token: string;
  directory: string;
  open(page: Page, route?: string): Promise<void>;
}

type DashboardFactory = (options?: {
  lessons?: SeedLesson[];
  dailyLimit?: number;
}) => Promise<Dashboard>;

function lessonInput(seed: SeedLesson, index: number): Record<string, unknown> {
  const nextReviewAt =
    seed.dueInDays !== undefined
      ? new Date(Date.now() + seed.dueInDays * DAY_MS)
      : new Date(Date.now() - (seed.dueDaysAgo ?? 1) * DAY_MS - index * 60_000);
  return {
    tool: "e2e",
    title: seed.title,
    problem: `The ${seed.title} problem showed up in production.`,
    mistake: `The code behind ${seed.title} assumed the wrong thing.`,
    rootCause: `The runtime behaves differently from what ${seed.title} expected.`,
    fixSummary: `Changed the code so ${seed.title} handles the real behavior.`,
    takeaway: `Remember the rule behind ${seed.title}.`,
    mistakePattern: seed.mistakePattern,
    whenNotApplicable: "Does not apply when the runtime guarantees the assumption.",
    concepts: seed.concepts ?? [`Concept for ${seed.title}`],
    reviewQuestions: [
      {
        question: `What went wrong in ${seed.title}?`,
        expectedAnswer: `The code behind ${seed.title} relied on behavior number ${index} that the runtime does not provide.`,
      },
    ],
    nextReviewAt: nextReviewAt.toISOString(),
  };
}

export const test = base.extend<{ dashboard: DashboardFactory }>({
  dashboard: async ({}, use) => {
    const started: Array<{ close(): Promise<void>; store: { close(): void }; directory: string }> =
      [];

    await use(async ({ lessons = [], dailyLimit } = {}) => {
      const directory = fs.mkdtempSync(path.join(os.tmpdir(), "fixmind-e2e-"));
      process.env.FIXMIND_DATA_DIR = directory;
      if (dailyLimit !== undefined) {
        fs.writeFileSync(
          path.join(directory, "config.json"),
          JSON.stringify({ dailyReviewLimit: dailyLimit }),
        );
      }
      const { createLessonStore } = await import(path.join(coreDist, "src/storage/index.js"));
      const { validateLessonInput } = await import(path.join(coreDist, "src/lessons/index.js"));
      const { startDashboard } = await import(path.join(coreDist, "src/dashboard.js"));

      const store = createLessonStore(path.join(directory, "learning.db"));
      for (const [index, seed] of lessons.entries()) {
        store.save(validateLessonInput(lessonInput(seed, index)));
      }
      const token = "e".repeat(64);
      const server = await startDashboard({
        port: 0,
        open: false,
        store,
        sessionToken: token,
        dashboardDirectory: path.join(coreDist, "dashboard"),
        onLessonChange: () => {},
      });
      started.push({ close: server.close, store, directory });

      return {
        url: server.url,
        token,
        directory,
        async open(page, route = "/") {
          await page.goto(`${server.url}${route}#token=${token}`);
        },
      };
    });

    for (const server of started) {
      await server.close();
      server.store.close();
      fs.rmSync(server.directory, { recursive: true, force: true });
    }
  },
});

export { expect } from "@playwright/test";

export function backlog(count: number): SeedLesson[] {
  return Array.from({ length: count }, (_, index) => ({ title: `Backlog lesson ${index + 1}` }));
}
