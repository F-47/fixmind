import { type LessonReader, lessonRank } from "./storage/index.js";
import type { Lesson } from "./types.js";

export interface InjectionOptions {
  limit?: number;
  projectDirectory?: string;
  platform?: NodeJS.Platform;
}

function normalizeProjectPath(value: string, platform: NodeJS.Platform): string {
  const unified = value.replace(/\\/g, "/");
  return platform === "win32" ? unified.toLowerCase() : unified;
}

function projectMatches(
  lesson: Lesson,
  projectDirectory: string,
  platform: NodeJS.Platform,
): boolean {
  const lessonPath = normalizeProjectPath(lesson.projectPath, platform);
  const cwd = normalizeProjectPath(projectDirectory, platform);
  if (!lessonPath || !cwd) return false;
  return lessonPath === cwd || lessonPath.startsWith(`${cwd}/`);
}

export function selectInjectionLessons(
  store: LessonReader,
  options: InjectionOptions = {},
): Lesson[] {
  const limit = Math.max(1, options.limit ?? 5);
  const projectDirectory = options.projectDirectory ?? process.cwd();
  const platform = options.platform ?? process.platform;

  const projectLessons = store
    .list(Number.MAX_SAFE_INTEGER)
    .filter(
      (lesson) =>
        lesson.status === "active" &&
        lesson.reviewCount > 0 &&
        projectMatches(lesson, projectDirectory, platform),
    )
    .sort((a, b) => lessonRank(b) - lessonRank(a));

  if (projectLessons.length > 0) return projectLessons.slice(0, limit);
  return store.topReviewed(limit);
}

export function formatSessionInjection(lessons: Lesson[]): string {
  if (lessons.length === 0) return "";
  const lines = lessons.map((lesson) => {
    const takeaway = lesson.takeaway ?? lesson.fixSummary;
    const scope = lesson.whenNotApplicable ? ` (Scope: ${lesson.whenNotApplicable})` : "";
    return `- **${lesson.title}** - ${takeaway}${scope}`;
  });
  return [
    "## Fixmind lessons for this project",
    "",
    "Recall these lessons from earlier fixes before making changes:",
    "",
    ...lines,
  ].join("\n");
}

export {
  configureSessionStartHook,
  injectionHookCommand,
  type SessionStartHookResult,
} from "./setup/profiles/claude.js";

export { type CursorMemoryRuleResult, configureCursorMemoryRule } from "./setup/profiles/cursor.js";
