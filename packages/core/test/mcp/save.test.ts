import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { buildMcpInstructions } from "../../src/mcp-instructions.js";
import { createLessonStore } from "../../src/storage/index.js";
import { initGitRepo, memoryLesson, runGit, TEACHING_SECTIONS } from "./helpers.js";

test("MCP exposes one save tool and persists a lesson", async () => {
  const dataDirectory = fs.mkdtempSync(path.join(os.tmpdir(), "fixmind-mcp-"));
  const transport = new StdioClientTransport({
    command: process.execPath,
    args: [path.resolve("dist/src/cli.js"), "mcp"],
    env: { ...process.env, FIXMIND_DATA_DIR: dataDirectory } as Record<string, string>,
    stderr: "pipe",
  });
  const client = new Client({ name: "fixmind-test", version: "1.0.0" });

  try {
    await client.connect(transport);
    const tools = await client.listTools();
    assert.deepEqual(
      tools.tools.map((tool) => tool.name),
      ["memory", "save_lesson"],
    );

    const result = await client.callTool({
      name: "save_lesson",
      arguments: {
        ...TEACHING_SECTIONS,
        tool: "windsurf",
        projectPath: dataDirectory,
        title: "Understand hydration",
        originalPrompt: "Fix the mismatch",
        problem: "Initial markup differed",
        mistake: "Read browser state during server rendering",
        rootCause: "The server and browser had different inputs",
        fixSummary: "Use stable initial state and load browser state after hydration",
        takeaway: "Keep the first server and browser render identical.",
        mistakePattern: "Hydration timing",
        whenNotApplicable:
          "Does not apply to values that are identical on server and client, like static labels.",
        concepts: ["hydration"],
        filesChanged: ["app/page.tsx"],
        codeExample: "useEffect(() => loadTheme(), [])",
        badCodeExample: "const theme = localStorage.getItem('theme')",
        goodCodeExample: "useEffect(() => loadTheme(), [])",
        codeExplanation:
          "The corrected version waits until the component is running in the browser.",
        practiceTask: "Build a component with stable server markup.",
        reviewQuestions: [
          {
            question: "Why must initial renders match?",
            expectedAnswer: "Hydration attaches to the server-rendered markup.",
          },
        ],
        understanding: "unknown",
        tags: [{ name: "nextjs", url: "https://nextjs.org/docs/messages/react-hydration-error" }],
      },
    });
    assert.equal(result.isError, undefined);

    const store = createLessonStore(path.join(dataDirectory, "learning.db"));
    try {
      const saved = store.list();
      assert.equal(saved.length, 1);
      assert.equal(saved[0].tool, "windsurf");
      assert.equal(saved[0].title, "Understand hydration");
      assert.match(saved[0].badCodeExample ?? "", /localStorage/);
      assert.match(saved[0].practiceTask ?? "", /stable server markup/);
      assert.equal(saved[0].mistakePattern, "Hydration timing");
      assert.match(saved[0].codeExplanation ?? "", /waits until/);
      assert.match(saved[0].whenNotApplicable ?? "", /static labels/);
    } finally {
      store.close();
    }
  } finally {
    await client.close();
    fs.rmSync(dataDirectory, { recursive: true, force: true });
  }
});

test("MCP instructions include lesson shapes for common bug types", () => {
  const instructions = buildMcpInstructions("strict");
  assert.match(instructions, /LESSON SHAPES/);
  assert.match(instructions, /Architecture boundary/);
  assert.match(instructions, /Stale state/);
  assert.match(instructions, /Async timing/);
});

test("MCP memory returns reviewed active lessons and skips superseded ones", async () => {
  const dataDirectory = fs.mkdtempSync(path.join(os.tmpdir(), "fixmind-mcp-memory-"));
  const dbPath = path.join(dataDirectory, "learning.db");
  const store = createLessonStore(dbPath);
  const oldLesson = store.save(
    memoryLesson("Hydration mismatch", "Keep the first server and browser render identical."),
  );
  store.updateReview(oldLesson.id, oldLesson.reviewQuestions, "understood");
  const newLesson = store.save(
    memoryLesson("Hydration fix", "Read browser-only state after mount."),
  );
  store.updateReview(newLesson.id, newLesson.reviewQuestions, "understood");
  store.supersede(oldLesson.id, newLesson.id, "The first lesson described the wrong fix.");
  const unrelated = store.save(
    memoryLesson("Stale closure", "Use the latest value in the effect."),
  );
  store.updateReview(unrelated.id, unrelated.reviewQuestions, "understood");
  store.close();

  const transport = new StdioClientTransport({
    command: process.execPath,
    args: [path.resolve("dist/src/cli.js"), "mcp"],
    env: { ...process.env, FIXMIND_DATA_DIR: dataDirectory } as Record<string, string>,
    stderr: "pipe",
  });
  const client = new Client({ name: "fixmind-test", version: "1.0.0" });

  try {
    await client.connect(transport);
    const result = await client.callTool({
      name: "memory",
      arguments: {
        ...TEACHING_SECTIONS,
        query: "hydration",
        limit: 5,
      },
    });
    assert.equal(result.isError, undefined);
    const text = (result.content as Array<{ text: string }>)[0].text;
    assert.match(text, /Hydration fix/);
    assert.doesNotMatch(text, /Hydration mismatch/);
    assert.doesNotMatch(text, /Stale closure/);
  } finally {
    await client.close();
    fs.rmSync(dataDirectory, { recursive: true, force: true });
  }
});

test("MCP infers tool name from MCP client info when omitted", async () => {
  const dataDirectory = fs.mkdtempSync(path.join(os.tmpdir(), "fixmind-mcp-clientinfo-"));
  const transport = new StdioClientTransport({
    command: process.execPath,
    args: [path.resolve("dist/src/cli.js"), "mcp"],
    env: { ...process.env, FIXMIND_DATA_DIR: dataDirectory } as Record<string, string>,
    stderr: "pipe",
  });
  const client = new Client({ name: "fixmind-test", version: "1.0.0" });

  try {
    await client.connect(transport);
    const result = await client.callTool({
      name: "save_lesson",
      arguments: {
        ...TEACHING_SECTIONS,
        projectPath: dataDirectory,
        title: "Detect tool from clientInfo",
        problem: "The tool field always defaulted to unknown-ai-tool",
        mistake: "The schema applied a static default instead of reading the MCP client identity",
        rootCause: "A zod default ran before the connected client's name was considered",
        fixSummary: "Fall back to the MCP client's clientInfo.name when tool is omitted",
        takeaway:
          "A static zod default always wins over runtime data unless the field is left unset.",
        whenNotApplicable:
          "Does not apply when the tool name is supplied explicitly by the caller.",
        concepts: ["MCP clientInfo"],
        badCodeExample: 'tool: z.string().trim().min(1).default("unknown-ai-tool")',
        goodCodeExample:
          'candidate.tool ||= server.server.getClientVersion()?.name ?? "unknown-ai-tool"',
        reviewQuestions: [
          {
            question: "Where does fixmind get the tool name when it is omitted?",
            expectedAnswer:
              "From the MCP client's clientInfo.name sent during the initialize handshake.",
          },
        ],
      },
    });
    assert.equal(result.isError, undefined);

    const store = createLessonStore(path.join(dataDirectory, "learning.db"));
    try {
      const saved = store.list();
      assert.equal(saved.length, 1);
      assert.equal(saved[0].tool, "fixmind-test");
    } finally {
      store.close();
    }
  } finally {
    await client.close();
    fs.rmSync(dataDirectory, { recursive: true, force: true });
  }
});

test("MCP autofills files and code context from the current git diff without guessing a pattern", async () => {
  const dataDirectory = fs.mkdtempSync(path.join(os.tmpdir(), "fixmind-mcp-git-autofill-"));
  const repoDir = path.join(dataDirectory, "repo");
  fs.mkdirSync(repoDir);
  initGitRepo(repoDir);
  fs.mkdirSync(path.join(repoDir, "app"), { recursive: true });
  fs.writeFileSync(
    path.join(repoDir, "app", "theme.tsx"),
    [
      "export function ThemeToggle() {",
      "  const theme = 'light';",
      "  return <div>{theme}</div>;",
      "}",
      "",
    ].join("\n"),
    "utf8",
  );
  runGit(repoDir, ["add", "app/theme.tsx"]);
  runGit(repoDir, ["commit", "-m", "initial theme"]);
  fs.writeFileSync(
    path.join(repoDir, "app", "theme.tsx"),
    [
      "export function ThemeToggle() {",
      "  const theme = localStorage.getItem('theme');",
      "  return <div>{theme}</div>;",
      "}",
      "",
    ].join("\n"),
    "utf8",
  );

  const transport = new StdioClientTransport({
    command: process.execPath,
    args: [path.resolve("dist/src/cli.js"), "mcp"],
    env: { ...process.env, FIXMIND_DATA_DIR: dataDirectory } as Record<string, string>,
    stderr: "pipe",
  });
  const client = new Client({ name: "fixmind-test", version: "1.0.0" });

  try {
    await client.connect(transport);
    const result = await client.callTool({
      name: "save_lesson",
      arguments: {
        ...TEACHING_SECTIONS,
        tool: "claude",
        projectPath: repoDir,
        title: "Keep browser-only state out of SSR",
        originalPrompt: "Fix the hydration warning",
        problem: "The rendered markup changed between server and browser",
        mistake: "Read localStorage during server rendering",
        rootCause: "The server cannot access browser-only storage while rendering",
        fixSummary:
          "Read localStorage after hydration so the server and browser render the same initial markup",
        takeaway: "Read browser-only state after mount, not during the first render.",
        whenNotApplicable: "Does not apply to code that only runs in the browser.",
        concepts: ["Server rendering"],
        reviewQuestions: [
          {
            question: "What should you do when a server render needs browser-only state?",
            expectedAnswer:
              "Render a stable initial state first, then read browser-only state after hydration.",
          },
        ],
        understanding: "unknown",
      },
    });
    assert.equal(
      result.isError,
      undefined,
      result.isError ? (result.content as Array<{ text: string }>)[0].text : undefined,
    );

    const store = createLessonStore(path.join(dataDirectory, "learning.db"));
    try {
      const saved = store.list();
      assert.equal(saved.length, 1);
      assert.deepEqual(saved[0].filesChanged, ["app/theme.tsx"]);
      assert.equal(saved[0].mistakePattern, undefined);
      assert.deepEqual(saved[0].concepts, ["Server rendering"]);
      assert.match(saved[0].codeExample ?? "", /localStorage/);
    } finally {
      store.close();
    }
  } finally {
    await client.close();
    fs.rmSync(dataDirectory, { recursive: true, force: true });
  }
});

test("MCP rejects a mechanical move/extract refactor with no code comparison", async () => {
  const dataDirectory = fs.mkdtempSync(path.join(os.tmpdir(), "fixmind-mcp-mechanical-"));
  const transport = new StdioClientTransport({
    command: process.execPath,
    args: [path.resolve("dist/src/cli.js"), "mcp"],
    env: { ...process.env, FIXMIND_DATA_DIR: dataDirectory } as Record<string, string>,
    stderr: "pipe",
  });
  const client = new Client({ name: "fixmind-test", version: "1.0.0" });
  try {
    await client.connect(transport);
    const result = await client.callTool({
      name: "save_lesson",
      arguments: {
        ...TEACHING_SECTIONS,
        tool: "claude",
        projectPath: dataDirectory,
        title: "Extract option helpers",
        problem: "The CLI file was too large",
        mistake: "Moved optionString and parseList into a separate file",
        rootCause: "The helpers were defined inline in cli.ts",
        fixSummary: "Extracted helpers into cli-options.ts",
        takeaway: "Group reusable option-parsing helpers in their own module.",
        whenNotApplicable:
          "Does not apply to helpers used by only one file - inlining is fine there.",
        concepts: ["single-responsibility"],
        reviewQuestions: [
          {
            question: "When should you extract helpers?",
            expectedAnswer: "When they are reused or obscure intent.",
          },
        ],
      },
    });
    assert.equal(result.isError, true);
    const text = (result.content as Array<{ text: string }>)[0].text;
    assert.match(text, /mechanical/i);

    const store = createLessonStore(path.join(dataDirectory, "learning.db"));
    try {
      assert.equal(store.list().length, 0);
    } finally {
      store.close();
    }
  } finally {
    await client.close();
    fs.rmSync(dataDirectory, { recursive: true, force: true });
  }
});

test("MCP appends quality warning when a real fix has no code examples", async () => {
  const dataDirectory = fs.mkdtempSync(path.join(os.tmpdir(), "fixmind-mcp-quality-"));
  const transport = new StdioClientTransport({
    command: process.execPath,
    args: [path.resolve("dist/src/cli.js"), "mcp"],
    env: { ...process.env, FIXMIND_DATA_DIR: dataDirectory } as Record<string, string>,
    stderr: "pipe",
  });
  const client = new Client({ name: "fixmind-test", version: "1.0.0" });
  try {
    await client.connect(transport);
    const result = await client.callTool({
      name: "save_lesson",
      arguments: {
        ...TEACHING_SECTIONS,
        tool: "claude",
        projectPath: dataDirectory,
        title: "Validate email before saving a profile",
        problem: "Users could save profiles with an empty email address",
        mistake: "Persisted the profile without checking that an email was present",
        rootCause:
          "The save handler trusted the form payload instead of validating required fields on the server",
        fixSummary:
          "Added a server-side check that rejects profiles missing an email before saving",
        takeaway: "Validate required fields on the server, not just in the UI.",
        whenNotApplicable: "Does not apply to fields that are genuinely optional.",
        concepts: ["input validation"],
        filesChanged: ["server/profile.ts"],
        reviewQuestions: [
          {
            question: "Where else should a required-field check like this live?",
            expectedAnswer:
              "On the server, for any field the UI marks required, since the UI check can be bypassed.",
          },
        ],
      },
    });
    assert.equal(result.isError, undefined);
    const text = (result.content as Array<{ text: string }>)[0].text;
    assert.ok(text.includes("Quality notice"), `Expected quality warning in: ${text}`);
    assert.ok(text.includes("Suggestions"), `Expected structured suggestions in: ${text}`);
    assert.ok(
      text.includes("badCodeExample") || text.includes("goodCodeExample"),
      `Expected code example guidance in: ${text}`,
    );
  } finally {
    await client.close();
    fs.rmSync(dataDirectory, { recursive: true, force: true });
  }
});

test("MCP supersedes a previous lesson via supersedesLessonId", async () => {
  const dataDirectory = fs.mkdtempSync(path.join(os.tmpdir(), "fixmind-mcp-supersede-"));
  const transport = new StdioClientTransport({
    command: process.execPath,
    args: [path.resolve("dist/src/cli.js"), "mcp"],
    env: { ...process.env, FIXMIND_DATA_DIR: dataDirectory } as Record<string, string>,
    stderr: "pipe",
  });
  const client = new Client({ name: "fixmind-test", version: "1.0.0" });

  try {
    await client.connect(transport);
    const tools = await client.listTools();
    assert.deepEqual(
      tools.tools.map((tool) => tool.name),
      ["memory", "save_lesson"],
    );

    const first = await client.callTool({
      name: "save_lesson",
      arguments: {
        ...TEACHING_SECTIONS,
        tool: "claude",
        projectPath: dataDirectory,
        title: "Wrong fix for hydration",
        problem: "Initial markup differed",
        mistake: "Read browser state during server rendering",
        rootCause: "The server and browser had different inputs",
        fixSummary: "Wrapped the read in a try/catch",
        takeaway: "A try/catch silences an error without fixing the underlying mismatch.",
        whenNotApplicable: "Does not apply once the actual SSR/browser mismatch is fixed.",
        concepts: ["hydration"],
        badCodeExample: "const theme = localStorage.getItem('theme')",
        goodCodeExample: "try { localStorage.getItem('theme') } catch {}",
        reviewQuestions: [
          {
            question: "Why did hydration fail?",
            expectedAnswer: "The initial renders differed",
          },
        ],
      },
    });
    assert.equal(first.isError, undefined);
    const firstText = (first.content as Array<{ text: string }>)[0].text;
    const oldId = /Saved learning lesson (\S+)\./.exec(firstText)?.[1];
    assert.ok(oldId, `Expected lesson id in: ${firstText}`);

    const second = await client.callTool({
      name: "save_lesson",
      arguments: {
        ...TEACHING_SECTIONS,
        tool: "claude",
        projectPath: dataDirectory,
        title: "Correct fix for hydration",
        problem: "Initial markup differed",
        mistake: "Read browser state during server rendering",
        rootCause: "The server and browser had different inputs",
        fixSummary: "Read browser state after hydration in useEffect",
        takeaway: "Read browser-only state inside useEffect, after the component has mounted.",
        whenNotApplicable: "Does not apply to values that are identical on server and client.",
        concepts: ["hydration"],
        badCodeExample: "const theme = localStorage.getItem('theme')",
        goodCodeExample: "useEffect(() => setTheme(localStorage.getItem('theme')), [])",
        reviewQuestions: [
          {
            question: "When is it safe to read localStorage?",
            expectedAnswer: "After the component has mounted in the browser",
          },
        ],
        supersedesLessonId: oldId,
        supersedeReason: "The try/catch silenced the error without fixing the SSR mismatch.",
      },
    });
    assert.equal(second.isError, undefined);
    const secondText = (second.content as Array<{ text: string }>)[0].text;
    assert.ok(
      secondText.includes(`Superseded lesson ${oldId}`),
      `Expected supersede confirmation in: ${secondText}`,
    );

    const store = createLessonStore(path.join(dataDirectory, "learning.db"));
    try {
      const oldLesson = store.get(oldId);
      assert.equal(oldLesson?.status, "superseded");
      assert.ok(oldLesson?.supersededBy);

      const newLesson = store.list().find((lesson) => lesson.id === oldLesson?.supersededBy);
      assert.equal(newLesson?.supersedes, oldId);
      assert.equal(
        newLesson?.supersedeReason,
        "The try/catch silenced the error without fixing the SSR mismatch.",
      );
    } finally {
      store.close();
    }
  } finally {
    await client.close();
    fs.rmSync(dataDirectory, { recursive: true, force: true });
  }
});

test("MCP warns when supersedesLessonId does not match an existing lesson", async () => {
  const dataDirectory = fs.mkdtempSync(path.join(os.tmpdir(), "fixmind-mcp-supersede-missing-"));
  const transport = new StdioClientTransport({
    command: process.execPath,
    args: [path.resolve("dist/src/cli.js"), "mcp"],
    env: { ...process.env, FIXMIND_DATA_DIR: dataDirectory } as Record<string, string>,
    stderr: "pipe",
  });
  const client = new Client({ name: "fixmind-test", version: "1.0.0" });

  try {
    await client.connect(transport);
    const result = await client.callTool({
      name: "save_lesson",
      arguments: {
        ...TEACHING_SECTIONS,
        tool: "claude",
        projectPath: dataDirectory,
        title: "Correct fix for hydration",
        problem: "Initial markup differed",
        mistake: "Read browser state during server rendering",
        rootCause: "The server and browser had different inputs",
        fixSummary: "Read browser state after hydration in useEffect",
        takeaway: "Read browser-only state inside useEffect, after the component has mounted.",
        whenNotApplicable: "Does not apply to values that are identical on server and client.",
        concepts: ["hydration"],
        badCodeExample: "const theme = localStorage.getItem('theme')",
        goodCodeExample: "useEffect(() => setTheme(localStorage.getItem('theme')), [])",
        reviewQuestions: [
          {
            question: "When is it safe to read localStorage?",
            expectedAnswer: "After the component has mounted in the browser",
          },
        ],
        supersedesLessonId: "00000000-0000-0000-0000-000000000000",
      },
    });
    assert.equal(result.isError, undefined);
    const text = (result.content as Array<{ text: string }>)[0].text;
    assert.ok(text.includes("was not found"), `Expected not-found warning in: ${text}`);
  } finally {
    await client.close();
    fs.rmSync(dataDirectory, { recursive: true, force: true });
  }
});
