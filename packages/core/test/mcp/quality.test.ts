import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { createLessonStore } from "../../src/storage/index.js";
import { TEACHING_SECTIONS } from "./helpers.js";

test("MCP rejects incomplete lesson input", async () => {
  const dataDirectory = fs.mkdtempSync(path.join(os.tmpdir(), "fixmind-mcp-invalid-"));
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
      arguments: { title: "Incomplete" },
    });
    assert.equal(result.isError, true);
  } finally {
    await client.close();
    fs.rmSync(dataDirectory, { recursive: true, force: true });
  }
});

test("MCP rejects a lesson missing whenNotApplicable", async () => {
  const dataDirectory = fs.mkdtempSync(path.join(os.tmpdir(), "fixmind-mcp-scope-"));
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
        title: "Missing scope",
        problem: "Initial markup differed",
        mistake: "Read browser state during server rendering",
        rootCause: "The server and browser had different inputs",
        fixSummary: "Use stable initial state and load browser state after hydration",
        takeaway: "Keep the first server and browser render identical.",
        concepts: ["hydration"],
        reviewQuestions: [
          {
            question: "Why must initial renders match?",
            expectedAnswer: "Hydration attaches to the server-rendered markup.",
          },
        ],
      },
    });
    assert.equal(result.isError, true);
  } finally {
    await client.close();
    fs.rmSync(dataDirectory, { recursive: true, force: true });
  }
});

test("MCP rejects a lesson where rootCause just repeats mistake", async () => {
  const dataDirectory = fs.mkdtempSync(path.join(os.tmpdir(), "fixmind-mcp-rootcause-dup-"));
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
        title: "Hydration mismatch",
        problem: "Initial markup differed",
        mistake: "Read localStorage during server-side rendering",
        rootCause: "Read localStorage during server-side rendering",
        fixSummary: "Moved the localStorage read into a useEffect that runs after mount",
        takeaway: "Read browser-only state inside useEffect, after mount.",
        whenNotApplicable: "Does not apply to values that are identical on server and client.",
        concepts: ["hydration"],
        reviewQuestions: [
          {
            question: "When is it safe to read localStorage?",
            expectedAnswer: "After the component has mounted in the browser.",
          },
        ],
      },
    });
    assert.equal(result.isError, true);
    const text = (result.content as Array<{ text: string }>)[0].text;
    assert.match(text, /rootCause/);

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

test("MCP rejects a styling-only change with no described behavior bug", async () => {
  const dataDirectory = fs.mkdtempSync(path.join(os.tmpdir(), "fixmind-mcp-ui-only-"));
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
        title: "Match save button color to design system",
        problem: "The save button's color didn't match the design system on the settings page",
        mistake:
          "Used a custom hex color for the save button's background instead of the design system's primary color token",
        rootCause:
          "The button's className hardcoded bg-[#2563eb] instead of the bg-primary utility class",
        fixSummary: "Changed the button's className from bg-[#2563eb] to bg-primary",
        takeaway: "Use design-system color tokens instead of hardcoded hex values.",
        whenNotApplicable:
          "Does not apply once a project has no shared design-system tokens at all.",
        concepts: ["styling"],
        reviewQuestions: [
          {
            question: "What did you change?",
            expectedAnswer: "Swapped a hardcoded hex color for a token.",
          },
        ],
      },
    });
    assert.equal(result.isError, true);
    const text = (result.content as Array<{ text: string }>)[0].text;
    assert.match(text, /UI-only|styling/i);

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

test("MCP rejects a lesson whose only review question is recall-only", async () => {
  const dataDirectory = fs.mkdtempSync(path.join(os.tmpdir(), "fixmind-mcp-recall-only-"));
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
        title: "Off-by-one when paginating results",
        problem: "The last item on each page was missing from the results list",
        mistake: "Used array.slice(start, start + pageSize - 1) to get a page of results",
        rootCause:
          "slice's end index is exclusive, so subtracting 1 drops the last element of every page instead of including it",
        fixSummary:
          "Changed the slice call to array.slice(start, start + pageSize), since slice already excludes the end index",
        takeaway:
          "Remember that Array.prototype.slice's end argument is exclusive - don't subtract 1 from it.",
        whenNotApplicable: "Does not apply to APIs whose end index is inclusive.",
        concepts: ["pagination"],
        badCodeExample: "items.slice(start, start + pageSize - 1)",
        goodCodeExample: "items.slice(start, start + pageSize)",
        reviewQuestions: [
          {
            question: "What did you change to fix the pagination bug?",
            expectedAnswer: "Removed the '- 1' from the slice end index.",
          },
        ],
      },
    });
    assert.equal(result.isError, true);
    const text = (result.content as Array<{ text: string }>)[0].text;
    assert.match(text, /transfer/i);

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

test("MCP rejects a lesson whose only review question asks how the bug was fixed", async () => {
  const dataDirectory = fs.mkdtempSync(path.join(os.tmpdir(), "fixmind-mcp-how-fix-"));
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
        title: "Crash when rendering a user with no avatar",
        problem:
          "The profile page crashed with 'Cannot read properties of null (reading url)' for users who never uploaded an avatar",
        mistake: "Rendered <img src={user.avatar.url}> assuming user.avatar was always an object",
        rootCause:
          "Accounts created before avatar uploads existed have user.avatar set to null instead of a placeholder object, so .url is read from null",
        fixSummary:
          "Render a placeholder image when user.avatar is null, since accessing .url on null throws before the fallback can run",
        takeaway:
          "Treat optional nested objects as possibly null and guard before accessing their properties.",
        whenNotApplicable:
          "Does not apply once the backend guarantees avatar is always populated with at least a default object.",
        concepts: ["null safety"],
        badCodeExample: "<img src={user.avatar.url} />",
        goodCodeExample: "<img src={user.avatar?.url ?? '/default-avatar.png'} />",
        reviewQuestions: [
          {
            question: "How did you fix this bug?",
            expectedAnswer: "Added a fallback to a placeholder image when user.avatar is null.",
          },
        ],
      },
    });
    assert.equal(result.isError, true);
    const text = (result.content as Array<{ text: string }>)[0].text;
    assert.match(text, /transfer/i);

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

test("MCP saves a real interaction bug described with styling vocabulary (overlay made a button unclickable)", async () => {
  const dataDirectory = fs.mkdtempSync(path.join(os.tmpdir(), "fixmind-mcp-unclickable-"));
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
        title: "Fix unclickable save button caused by an overlapping overlay",
        problem:
          "The 'Save' button on the settings page became unclickable - clicking anywhere on it had no effect",
        mistake:
          "Gave a decorative overlay div a higher z-index in its className than the button beneath it, assuming styling order in the stylesheet (not z-index) controlled which element received clicks",
        rootCause:
          "An element with a higher z-index sits above elements behind it in the stacking order and intercepts pointer events meant for them, regardless of the order styles are declared in the CSS",
        fixSummary:
          "Lowered the overlay's z-index below the button's in its className, so click events reach the button instead of being captured by the overlay",
        takeaway:
          "A higher z-index element intercepts clicks meant for elements behind it - check stacking order, not just CSS declaration order, when something becomes unclickable.",
        whenNotApplicable:
          "Does not apply when the overlay is meant to block interaction with the content behind it, like a modal backdrop.",
        concepts: ["z-index", "stacking context", "pointer events"],
        badCodeExample:
          '<div className="overlay z-50" />\n<button className="save-button z-10">Save</button>',
        goodCodeExample:
          '<div className="overlay z-0" />\n<button className="save-button z-10">Save</button>',
        reviewQuestions: [
          {
            question:
              "A teammate adds a full-page loading spinner with a high z-index, and afterward a modal's close button stops responding to clicks even though the spinner is hidden. What's the likely cause, and what would you check?",
            expectedAnswer:
              "The hidden spinner (or its container) may still be in the DOM with a z-index above the modal, intercepting clicks even while visually hidden. Check whether the element is actually removed/display:none, and compare z-index/stacking order against the modal.",
          },
        ],
      },
    });
    assert.equal(
      result.isError,
      undefined,
      result.isError ? (result.content as Array<{ text: string }>)[0].text : undefined,
    );

    const store = createLessonStore(path.join(dataDirectory, "learning.db"));
    try {
      assert.equal(store.list().length, 1);
    } finally {
      store.close();
    }
  } finally {
    await client.close();
    fs.rmSync(dataDirectory, { recursive: true, force: true });
  }
});

test("MCP rejects a lesson where fixSummary just repeats mistake", async () => {
  const dataDirectory = fs.mkdtempSync(path.join(os.tmpdir(), "fixmind-mcp-fixsummary-dup-"));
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
        title: "Hydration mismatch",
        problem: "Initial markup differed",
        mistake: "Read localStorage during server-side rendering",
        rootCause: "Browser-only APIs are unavailable while the server renders the page",
        fixSummary: "Read localStorage during server-side rendering",
        takeaway: "Read browser-only state inside useEffect, after mount.",
        whenNotApplicable: "Does not apply to values that are identical on server and client.",
        concepts: ["hydration"],
        reviewQuestions: [
          {
            question: "When is it safe to read localStorage?",
            expectedAnswer: "After the component has mounted in the browser.",
          },
        ],
      },
    });
    assert.equal(result.isError, true);
    const text = (result.content as Array<{ text: string }>)[0].text;
    assert.match(text, /fixSummary/);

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

test("MCP requires the article sections and rejects a one-line concept explanation", async () => {
  const dataDirectory = fs.mkdtempSync(path.join(os.tmpdir(), "fixmind-mcp-article-"));
  const transport = new StdioClientTransport({
    command: process.execPath,
    args: [path.resolve("dist/src/cli.js"), "mcp"],
    env: { ...process.env, FIXMIND_DATA_DIR: dataDirectory } as Record<string, string>,
    stderr: "pipe",
  });
  const client = new Client({ name: "fixmind-test", version: "1.0.0" });
  const base = {
    title: "Await the body, not just the response",
    problem: "Every field of the API response rendered as undefined",
    mistake: "Treated the resolved fetch promise as the parsed body",
    rootCause: "fetch resolves on headers; the body is a separate stream",
    fixSummary: "Await res.json() so the code reads the parsed body instead of the Response",
    takeaway: "fetch() resolves on headers, not on a parsed body.",
    whenNotApplicable: "Does not apply to clients like axios that parse the body for you.",
    concepts: ["HTTP"],
    reviewQuestions: [
      {
        question: "Why does fetch hand you a Response before the data arrives?",
        expectedAnswer: "Headers arrive first; the body streams afterward and must be read.",
      },
    ],
  };
  try {
    await client.connect(transport);
    for (const missing of ["context", "conceptExplanation", "howToSpot"] as const) {
      const { [missing]: _omitted, ...sections } = TEACHING_SECTIONS;
      const result = await client.callTool({
        name: "save_lesson",
        arguments: { ...base, ...sections },
      });
      assert.equal(result.isError, true, `a lesson without ${missing} must be rejected`);
    }
    const oneLiner = await client.callTool({
      name: "save_lesson",
      arguments: { ...base, ...TEACHING_SECTIONS, conceptExplanation: "fetch resolves early." },
    });
    assert.equal(oneLiner.isError, true, "a one-line conceptExplanation must be rejected");
  } finally {
    await client.close();
    fs.rmSync(dataDirectory, { recursive: true, force: true });
  }
});
