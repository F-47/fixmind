import { describe, expect, it } from "vitest";
import { diffLines } from "@/lib/diff";
import {
  formatDateTime,
  formatToolName,
  formatWeek,
  statusColor,
  statusLabel,
  webLink,
  weekStartOf,
} from "@/lib/format";
import {
  DEFAULT_LESSON_FILTERS,
  filterLessons,
  filtersFromParams,
  filtersToParams,
  hasActiveFilters,
} from "@/lib/lesson-filters";
import { findProactiveMemoryMatches } from "@/lib/proactive-memory";
import { recallCoverage } from "@/lib/recall";
import { makeLesson } from "../fixtures";

describe("format helpers", () => {
  it("turns tool ids into readable names", () => {
    expect(formatToolName("codex-mcp-client")).toBe("Codex Mcp Client");
    expect(formatToolName("claude_code")).toBe("Claude Code");
  });

  it("labels learning status", () => {
    expect(statusLabel("understood")).toBe("Learned");
    expect(statusLabel("partial")).toBe("Not learned");
    expect(statusColor("understood")).toBe("text-positive");
    expect(statusColor("unknown")).toBe("text-warn");
  });

  it("finds the Monday that starts a week, in UTC", () => {
    expect(weekStartOf("2026-12-23T15:00:00Z")).toBe("2026-12-21");
    expect(weekStartOf("2026-12-21T00:00:00Z")).toBe("2026-12-21");
    expect(weekStartOf("2026-12-27T23:59:00Z")).toBe("2026-12-21");
    expect(formatWeek("2026-12-21")).toMatch(/21/);
  });

  it("says Never when there is no time to format", () => {
    expect(formatDateTime(undefined)).toBe("Never");
    expect(formatDateTime("2026-12-23T10:00:00Z")).toMatch(/2026/);
  });

  it("only allows http and https links", () => {
    expect(webLink("https://react.dev")).toBe("https://react.dev");
    expect(webLink("javascript:alert(1)")).toBeUndefined();
    expect(webLink("not a url")).toBeUndefined();
    expect(webLink(undefined)).toBeUndefined();
  });
});

describe("lesson filters", () => {
  const now = new Date("2026-12-23T00:00:00Z");
  const recent = makeLesson({
    id: "recent",
    title: "Revoke object URLs",
    createdAt: "2026-12-20T00:00:00Z",
    understanding: "understood",
    tool: "claude-code",
    concepts: ["Resource cleanup"],
    filesChanged: ["src/upload/Preview.tsx"],
    mistakePattern: "Missing cleanup",
  });
  const old = makeLesson({
    id: "old",
    title: "Pagination off by one",
    createdAt: "2026-01-01T00:00:00Z",
    status: "superseded",
    tool: "codex",
    mistakePattern: "Off-by-one",
  });
  const lessons = [recent, old];
  const ids = (filters: Partial<typeof DEFAULT_LESSON_FILTERS>) =>
    filterLessons(lessons, { ...DEFAULT_LESSON_FILTERS, ...filters }, now).map(
      (lesson) => lesson.id,
    );

  it("matches every word of a text query anywhere in the lesson", () => {
    expect(ids({ query: "revoke urls" })).toEqual(["recent"]);
    expect(ids({ query: "revoke pagination" })).toEqual([]);
  });

  it("filters by state, status, tool, date, week and fields", () => {
    expect(ids({ learningState: "understood" })).toEqual(["recent"]);
    expect(ids({ learningState: "learning" })).toEqual(["old"]);
    expect(ids({ understanding: "understood" })).toEqual(["recent"]);
    expect(ids({ status: "superseded" })).toEqual(["old"]);
    expect(ids({ client: "codex" })).toEqual(["old"]);
    expect(ids({ date: "7d" })).toEqual(["recent"]);
    expect(ids({ date: "30d" })).toEqual(["recent"]);
    expect(ids({ date: "90d" })).toEqual(["recent"]);
    expect(ids({ date: "older" })).toEqual(["old"]);
    expect(ids({ week: "2026-12-14" })).toEqual(["recent"]);
    expect(ids({ concept: "cleanup" })).toEqual(["recent"]);
    expect(ids({ file: "preview" })).toEqual(["recent"]);
    expect(ids({ pattern: "off by one" })).toEqual(["old"]);
  });

  it("round-trips filters through URL parameters and ignores unknown values", () => {
    const filters = {
      ...DEFAULT_LESSON_FILTERS,
      query: "hooks",
      client: "codex",
      date: "7d" as const,
    };
    const params = filtersToParams(filters);
    expect(params.get("model")).toBe("codex");
    expect(params.has("status")).toBe(false);
    expect(filtersFromParams(params)).toEqual(filters);

    const messy = filtersFromParams(new URLSearchParams("date=forever&week=not-a-date"));
    expect(messy.date).toBe("all");
    expect(messy.week).toBe("");
    expect(hasActiveFilters(DEFAULT_LESSON_FILTERS)).toBe(false);
    expect(hasActiveFilters(filters)).toBe(true);
  });
});

describe("recall coverage", () => {
  it("measures how many key terms of the reference the answer used", () => {
    const coverage = recallCoverage(
      "revoke the object url",
      "Revoke the object URL whenever the preview component unmounts",
    );
    expect(coverage.hasSignal).toBe(true);
    expect(coverage.missingTerms).toEqual(["whenever", "preview", "component", "unmounts"]);
    expect(coverage.ratio).toBeCloseTo(2 / 6);
  });

  it("gives no signal for references that are too short to judge", () => {
    expect(recallCoverage("anything", "Use await")).toEqual({
      ratio: 1,
      missingTerms: [],
      hasSignal: false,
    });
  });
});

describe("code diff", () => {
  it("highlights only the changed tokens of a paired line", () => {
    const before = "const a = 1;\nconst theme = localStorage.getItem('t');";
    const after = "const a = 1;\nconst theme = useStoredTheme();";

    const bad = diffLines(before, after, "bad");
    const good = diffLines(before, after, "good");

    expect(bad[0]).toEqual({ text: "const a = 1;", changedRanges: [] });
    const [start, end] = bad[1].changedRanges[0];
    expect(bad[1].text.slice(start, end)).toContain("localStorage");
    expect(good[1].text.slice(...good[1].changedRanges[0])).toContain("useStoredTheme");
  });

  it("marks whole lines that only exist on one side", () => {
    const good = diffLines("a", "a\nb", "good");
    expect(good[1]).toEqual({ text: "b", changedRanges: [[0, 1]] });
  });
});

describe("proactive memory", () => {
  it("finds active lessons that share a specific signal and skips weak matches", () => {
    const current = makeLesson({
      id: "current",
      title: "Clean up interval timers",
      mistakePattern: "Missing cleanup",
      concepts: ["React effects"],
    });
    const strong = makeLesson({
      id: "strong",
      title: "Clean up event listeners",
      mistakePattern: "Missing cleanup",
      concepts: ["React effects"],
    });
    const superseded = makeLesson({ ...strong, id: "superseded", status: "superseded" });
    const weak = makeLesson({ id: "weak", title: "Unrelated database migration" });

    const matches = findProactiveMemoryMatches(current, [current, strong, superseded, weak]);

    expect(matches.map((match) => match.lesson.id)).toEqual(["strong"]);
    expect(matches[0].matchedFields).toContain("pattern");
  });
});
