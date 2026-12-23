#!/usr/bin/env node
import path from "node:path";
import { fileURLToPath } from "node:url";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import { readConfig } from "./config.js";
import { readGitContext } from "./git.js";
import { buildGitAutofill } from "./git-autofill.js";
import {
  createLessons,
  formatLessonQualityFeedback,
  MAX_FIELD_LENGTH,
  pushInBackground,
} from "./lessons/index.js";
import { buildMcpInstructions } from "./mcp-instructions.js";
import { formatMemoryResults, getMemoryResults } from "./memory.js";
import { databasePath } from "./paths.js";
import { formatRepeatNotice } from "./repeats.js";
import { createLessonStore, initializeDataDirectory, type LessonStore } from "./storage/index.js";
import { readInstalledVersion } from "./version.js";

const reviewQuestionSchema = z.object({
  question: z
    .string()
    .trim()
    .min(1)
    .max(MAX_FIELD_LENGTH.question)
    .describe(
      "A TRANSFER question - apply the lesson to a different situation, spot the same mistake elsewhere, or predict an outcome. Do not ask 'what did you change' or 'summarize the fix'.",
    ),
  expectedAnswer: z
    .string()
    .trim()
    .min(1)
    .max(MAX_FIELD_LENGTH.expectedAnswer)
    .describe(
      "The reasoning a developer who understood rootCause/takeaway would give - not just a description of the diff.",
    ),
});

const memoryInputSchema = z.object({
  query: z
    .string()
    .trim()
    .min(1)
    .optional()
    .describe("A short memory query derived from the current task or mistake pattern."),
  limit: z.number().int().min(1).max(10).default(5).describe("How many memory lessons to return."),
});

export const lessonInputSchema = z.object({
  tool: z
    .string()
    .trim()
    .min(1)
    .optional()
    .describe(
      "The calling AI tool's name. Usually omit this — it is detected automatically from the MCP client.",
    ),
  projectPath: z
    .string()
    .trim()
    .min(1)
    .optional()
    .describe(
      "RECOMMENDED. Absolute path of the repository you fixed. Fixmind reads its git diff to fill in missing fields and shows the lesson in that project's future sessions.",
    ),
  title: z.string().trim().min(1).max(MAX_FIELD_LENGTH.title),
  originalPrompt: z.string().max(MAX_FIELD_LENGTH.originalPrompt).default(""),
  problem: z
    .string()
    .trim()
    .min(1)
    .max(MAX_FIELD_LENGTH.problem)
    .describe(
      "The user-visible SYMPTOM - what broke, what error appeared, or what was observed. The 'what happened', not the 'why'.",
    ),
  mistake: z
    .string()
    .trim()
    .min(1)
    .max(MAX_FIELD_LENGTH.mistake)
    .describe(
      "The wrong assumption or approach in the code that caused the symptom - the flawed thinking, not just the line that changed.",
    ),
  rootCause: z
    .string()
    .trim()
    .min(1)
    .max(MAX_FIELD_LENGTH.rootCause)
    .describe(
      "WHY the mistake produced the symptom. Must add information beyond problem and mistake, not restate either of them.",
    ),
  fixSummary: z
    .string()
    .trim()
    .min(1)
    .max(MAX_FIELD_LENGTH.fixSummary)
    .describe("WHY the new code avoids the root cause - not just what code changed."),
  context: z
    .string()
    .trim()
    .min(40)
    .max(MAX_FIELD_LENGTH.context)
    .describe(
      "REQUIRED. 'The situation': 1-3 sentences on what was being built and what was observed, in general terms a reader who never saw this project can follow. No file paths or internal project names.",
    ),
  conceptExplanation: z
    .string()
    .trim()
    .min(150)
    .max(MAX_FIELD_LENGTH.conceptExplanation)
    .describe(
      "REQUIRED. 'How it really works': explain the underlying mechanism (how the API, runtime, or language feature actually behaves and why that produces the symptom) the way you would teach a teammate. A short paragraph, not a one-line rule.",
    ),
  howToSpot: z
    .string()
    .trim()
    .min(40)
    .max(MAX_FIELD_LENGTH.howToSpot)
    .describe(
      "REQUIRED. 'How to spot it next time': the observable symptom plus one or two concrete checks that confirm this cause, so the developer can recognize it without an AI.",
    ),
  relatedPitfalls: z
    .string()
    .trim()
    .min(1)
    .max(MAX_FIELD_LENGTH.relatedPitfalls)
    .optional()
    .describe(
      "RECOMMENDED. 'Where else this bites': other forms the same mistake takes, in one to three short items.",
    ),
  takeaway: z
    .string()
    .trim()
    .min(1)
    .max(MAX_FIELD_LENGTH.takeaway)
    .describe(
      "REQUIRED. One plain sentence the developer should memorize. Example: 'Always revoke object URLs when a component unmounts.'",
    ),
  mistakePattern: z
    .string()
    .trim()
    .min(1)
    .max(MAX_FIELD_LENGTH.mistakePattern)
    .optional()
    .describe(
      "STRONGLY RECOMMENDED. A 2–4 word reusable category. Examples: Missing cleanup, Stale closure, Off-by-one, Wrong event lifetime. Fixmind uses it to spot repeated mistakes, so reuse the same name when the same kind of mistake comes back.",
    ),
  whenNotApplicable: z
    .string()
    .trim()
    .min(1)
    .max(MAX_FIELD_LENGTH.whenNotApplicable)
    .describe(
      "REQUIRED. When would this fix/advice NOT apply - a different framework version, a context where the same code is actually correct, or a case needing a different fix. Forces the lesson to state its scope, not just the one fix.",
    ),
  concepts: z
    .array(z.string().trim().min(1))
    .optional()
    .describe(
      "REQUIRED. One to three concepts the lesson teaches, such as 'React hooks' or 'HTTP caching'.",
    ),
  filesChanged: z.array(z.string().trim().min(1)).default([]),
  codeExample: z.string().max(MAX_FIELD_LENGTH.codeExample).optional(),
  badCodeExample: z
    .string()
    .max(MAX_FIELD_LENGTH.badCodeExample)
    .optional()
    .describe(
      "STRONGLY RECOMMENDED when code is involved. A minimal snippet showing the mistake. Omit only for concept-only lessons with no code change.",
    ),
  goodCodeExample: z
    .string()
    .max(MAX_FIELD_LENGTH.goodCodeExample)
    .optional()
    .describe(
      "STRONGLY RECOMMENDED when code is involved. The corrected snippet. Must pair with badCodeExample.",
    ),
  codeExplanation: z
    .string()
    .max(MAX_FIELD_LENGTH.codeExplanation)
    .optional()
    .describe(
      "A short explanation of the key difference between the broken and corrected examples.",
    ),
  practiceTask: z
    .string()
    .max(MAX_FIELD_LENGTH.practiceTask)
    .optional()
    .describe("A small exercise the developer can do without copying the fix."),
  reviewQuestions: z.array(reviewQuestionSchema).min(1),
  understanding: z.enum(["understood", "partial", "copied_blindly", "unknown"]).default("unknown"),
  tags: z
    .array(
      z.object({
        name: z.string().trim().min(1),
        url: z.string().min(1).optional(),
      }),
    )
    .default([]),
  supersedesLessonId: z
    .string()
    .trim()
    .min(1)
    .optional()
    .describe(
      "If this lesson corrects a PREVIOUS lesson you saved earlier in this conversation that turned out to be wrong or incomplete, set this to that lesson's id (from its 'Saved learning lesson <id>' response). The old lesson is marked superseded and hidden from future search/review, but kept in history.",
    ),
  supersedeReason: z
    .string()
    .trim()
    .min(1)
    .max(MAX_FIELD_LENGTH.supersedeReason)
    .optional()
    .describe(
      "Use together with supersedesLessonId. One sentence on what was wrong with the old lesson and why this one replaces it.",
    ),
});

export function createLearningLessonServer(
  store: LessonStore = createLessonStore(),
  onLessonChange: () => void = pushInBackground(store),
): {
  server: McpServer;
  close: () => void;
} {
  const lessons = createLessons({ store, onChange: onLessonChange });
  const captureMode = readConfig().captureMode;
  const server = new McpServer(
    { name: "fixmind", version: readInstalledVersion() },
    { instructions: buildMcpInstructions(captureMode) },
  );

  server.registerTool(
    "memory",
    {
      title: "Recall Memory",
      description: "Retrieve a small set of relevant reviewed lessons to reuse as guidance.",
      inputSchema: memoryInputSchema,
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
    },
    async (arguments_) => {
      try {
        const lessons = getMemoryResults(store, {
          query: arguments_.query,
          limit: arguments_.limit,
        });
        return {
          content: [
            {
              type: "text" as const,
              text: formatMemoryResults(lessons),
            },
          ],
        };
      } catch (error) {
        return {
          isError: true,
          content: [
            {
              type: "text" as const,
              text: error instanceof Error ? error.message : String(error),
            },
          ],
        };
      }
    },
  );

  server.registerTool(
    "save_lesson",
    {
      title: "Save Lesson",
      description: "Save a concise local learning lesson after a meaningful coding fix.",
      inputSchema: lessonInputSchema,
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: false,
        openWorldHint: false,
      },
    },
    async (arguments_) => {
      try {
        const candidate = { ...arguments_ };
        candidate.tool ||= server.server.getClientVersion()?.name ?? "unknown-ai-tool";
        const projectPath = candidate.projectPath;
        if (projectPath && (candidate.filesChanged.length === 0 || !candidate.codeExample)) {
          const autofill = buildGitAutofill(readGitContext(projectPath));
          if (candidate.filesChanged.length === 0) candidate.filesChanged = autofill.filesChanged;
          candidate.codeExample ||= autofill.codeExample;
        }

        const {
          lesson: saved,
          quality,
          repeats,
        } = lessons.save({ ...candidate, projectPath }, "mcp");

        const requestedSupersede = candidate.supersedesLessonId?.trim();
        const supersedeLines: string[] = [];
        if (requestedSupersede) {
          supersedeLines.push(
            saved.supersedes
              ? `Superseded lesson ${requestedSupersede} (hidden from future search/review).`
              : `Warning: supersedesLessonId ${requestedSupersede} was not found - nothing was marked superseded.`,
          );
        }

        return {
          content: [
            {
              type: "text" as const,
              text: [
                `Saved learning lesson ${saved.id}.`,
                `Title: ${saved.title}`,
                `Next review: ${saved.nextReviewAt}`,
                `Database: ${databasePath()}`,
                ...(supersedeLines.length ? ["", ...supersedeLines] : []),
                ...(repeats.length
                  ? [
                      "",
                      ...formatRepeatNotice(saved.mistakePattern, repeats),
                      "Tell the developer this mistake has come up before.",
                    ]
                  : []),
                ...(quality.warnings.length || quality.fieldHints.length
                  ? ["", ...formatLessonQualityFeedback(quality)]
                  : []),
              ].join("\n"),
            },
          ],
        };
      } catch (error) {
        return {
          isError: true,
          content: [
            {
              type: "text" as const,
              text: error instanceof Error ? error.message : String(error),
            },
          ],
        };
      }
    },
  );

  return { server, close: () => store.close() };
}

export async function startMcpServer(): Promise<void> {
  initializeDataDirectory();
  const { server, close } = createLearningLessonServer();
  const transport = new StdioServerTransport();
  const shutdown = async (): Promise<void> => {
    await server.close();
    close();
  };
  process.once("SIGINT", () => void shutdown());
  process.once("SIGTERM", () => void shutdown());
  await server.connect(transport);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  startMcpServer().catch((error: unknown) => {
    console.error(`Fixmind MCP error: ${error instanceof Error ? error.message : String(error)}`);
    process.exitCode = 1;
  });
}
