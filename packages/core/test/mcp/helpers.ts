import { execFileSync } from "node:child_process";

export function runGit(cwd: string, args: string[]): void {
  execFileSync("git", args, { cwd, stdio: "ignore" });
}

export const TEACHING_SECTIONS = {
  context:
    "A page remembered a user preference in the browser. On first load it briefly showed the wrong state before correcting itself.",
  conceptExplanation:
    "Server rendering produces HTML where browser-only APIs do not exist, so the server renders a default. The browser then hydrates that HTML by rendering again and expects identical output; reading browser state during that first render makes the outputs differ.",
  howToSpot:
    "A flash of wrong content on first load plus a hydration mismatch warning in the console.",
};

export function initGitRepo(repoDir: string): void {
  runGit(repoDir, ["init"]);
  runGit(repoDir, ["config", "user.email", "fixmind@example.com"]);
  runGit(repoDir, ["config", "user.name", "Fixmind Test"]);
}

export function memoryLesson(title: string, takeaway: string) {
  return {
    tool: "claude",
    projectPath: "/tmp/fixmind-memory",
    title,
    originalPrompt: `Fix ${title}`,
    problem: `${title} broke the task`,
    mistake: `Used the wrong approach for ${title}`,
    rootCause: `The code assumed the wrong behavior for ${title}`,
    fixSummary: `Changed the logic for ${title}`,
    takeaway,
    whenNotApplicable: `Does not apply when ${title.toLowerCase()} is already correct`,
    concepts: [title.toLowerCase()],
    reviewQuestions: [
      {
        question: `How does ${title} transfer?`,
        expectedAnswer: takeaway,
      },
    ],
  };
}
