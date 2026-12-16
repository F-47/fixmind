import {
  Ban,
  Bug,
  FolderGit2,
  GitFork,
  Lightbulb,
  Link2,
  type LucideIcon,
  MapPin,
  MessageCircleQuestionMark,
  ScanSearch,
  Wrench,
} from "lucide-react";
import type { DashboardLesson } from "@/lib/types";

export interface LessonSectionInfo {
  id: string;
  title: string;
  icon: LucideIcon;
}

export const SECTIONS = {
  situation: { id: "situation", title: "The situation", icon: MapPin },
  problem: { id: "problem", title: "What went wrong", icon: Bug },
  cause: { id: "cause", title: "Why it happened", icon: Lightbulb },
  fix: { id: "fix", title: "The fix", icon: Wrench },
  spot: { id: "spot", title: "How to spot it next time", icon: ScanSearch },
  pitfalls: { id: "pitfalls", title: "Where else this bites", icon: GitFork },
  scope: { id: "scope", title: "When this doesn't apply", icon: Ban },
  check: { id: "check", title: "Check your understanding", icon: MessageCircleQuestionMark },
  project: { id: "project", title: "Project details", icon: FolderGit2 },
  related: { id: "related", title: "Related lessons", icon: Link2 },
} satisfies Record<string, LessonSectionInfo>;

export const hasProjectDetails = (lesson: DashboardLesson) =>
  Boolean(lesson.originalPrompt) || lesson.filesChanged.length > 0;

export function visibleSections(
  lesson: DashboardLesson,
  { fixHidden, hasRelated }: { fixHidden: boolean; hasRelated: boolean },
): LessonSectionInfo[] {
  const visibility: Record<keyof typeof SECTIONS, boolean> = {
    situation: Boolean(lesson.context),
    problem: true,
    cause: true,
    fix: !fixHidden,
    spot: !fixHidden && Boolean(lesson.howToSpot),
    pitfalls: !fixHidden && Boolean(lesson.relatedPitfalls),
    scope: true,
    check: true,
    project: hasProjectDetails(lesson),
    related: hasRelated,
  };
  return (Object.keys(SECTIONS) as Array<keyof typeof SECTIONS>)
    .filter((key) => visibility[key])
    .map((key) => SECTIONS[key]);
}
