import type { GitContext } from "./git.js";
import { MAX_FIELD_LENGTH } from "./lessons/index.js";

export interface GitAutofill {
  filesChanged: string[];
  codeExample?: string;
}

export function buildGitAutofill(git: GitContext): GitAutofill {
  return {
    filesChanged: git.filesChanged,
    codeExample: extractCodeExample(git.sourceDiff),
  };
}

function extractCodeExample(sourceDiff?: string): string | undefined {
  if (!sourceDiff) return undefined;

  const lines = sourceDiff.split(/\r?\n/);
  const snippet: string[] = [];
  let inFirstHunk = false;
  let sawAddition = false;

  for (const line of lines) {
    if (line.startsWith("diff --git ")) {
      if (inFirstHunk && snippet.length > 0) break;
      continue;
    }
    if (line.startsWith("@@")) {
      if (inFirstHunk && snippet.length > 0) break;
      inFirstHunk = true;
      continue;
    }
    if (!inFirstHunk) continue;
    if (line.startsWith("--- ") || line.startsWith("+++ ") || line.startsWith("index ")) continue;
    if (line.startsWith("\\ No newline")) continue;
    if (line.startsWith("-")) continue;
    if (line.startsWith("+")) {
      sawAddition = true;
      snippet.push(line.slice(1));
    } else if (line.startsWith(" ")) {
      snippet.push(line.slice(1));
    }
    if (snippet.length >= 10) break;
  }

  const cleaned = trimBlankEdges(snippet);
  if (!sawAddition || cleaned.length < 2) return undefined;
  const example = cleaned.join("\n");
  return example.length <= MAX_FIELD_LENGTH.codeExample ? example : undefined;
}

function trimBlankEdges(lines: string[]): string[] {
  let start = 0;
  let end = lines.length;
  while (start < end && lines[start].trim() === "") start++;
  while (end > start && lines[end - 1].trim() === "") end--;
  return lines.slice(start, end);
}
