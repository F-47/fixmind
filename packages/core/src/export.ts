import type { Lesson } from "./types.js";

const NOT_CAPTURED = "_Not captured._";

export function lessonToMarkdown(lesson: Lesson): string {
  const lines: string[] = [];

  lines.push(`# ${lesson.title}`);
  lines.push("");
  lines.push(
    [
      `Tool: ${lesson.tool}`,
      `Created: ${isoDay(lesson.createdAt)}`,
      `Updated: ${isoDay(lesson.updatedAt)}`,
      `Understanding: ${lesson.understanding}`,
      `Reviews completed: ${lesson.reviewCount}`,
      `Next review: ${isoDay(lesson.nextReviewAt)}`,
    ].join(" | "),
  );
  lines.push("");

  lines.push(`**Concepts:** ${lesson.concepts.join(", ")}`);
  if (lesson.tags.length) {
    const tags = lesson.tags.map((tag) => (tag.url ? `[${tag.name}](${tag.url})` : tag.name));
    lines.push(`**Tags:** ${tags.join(", ")}`);
  }
  lines.push("");

  const pushOptionalSection = (heading: string, body: string | undefined): void => {
    if (!body) return;
    lines.push(`## ${heading}`);
    lines.push(body);
    lines.push("");
  };

  pushOptionalSection("The situation", lesson.context);

  lines.push("## Problem");
  lines.push(lesson.problem);
  lines.push("");

  lines.push("## Mistake");
  lines.push(lesson.mistake);
  lines.push("");

  lines.push("## Root cause");
  lines.push(lesson.rootCause);
  lines.push("");

  pushOptionalSection("How it really works", lesson.conceptExplanation);

  lines.push("## Fix");
  lines.push(lesson.fixSummary);
  lines.push("");

  pushOptionalSection("How to spot it next time", lesson.howToSpot);
  pushOptionalSection("Where else this bites", lesson.relatedPitfalls);

  lines.push("## Takeaway");
  lines.push(lesson.takeaway || NOT_CAPTURED);
  lines.push("");

  lines.push("## When this doesn't apply");
  lines.push(lesson.whenNotApplicable || NOT_CAPTURED);
  lines.push("");

  if (lesson.badCodeExample || lesson.goodCodeExample || lesson.codeExample) {
    lines.push("## Code comparison");
    lines.push("");
    lines.push("Wrong:");
    lines.push("```");
    lines.push(lesson.badCodeExample || NOT_CAPTURED);
    lines.push("```");
    lines.push("");
    lines.push("Correct:");
    lines.push("```");
    lines.push(lesson.goodCodeExample || lesson.codeExample || NOT_CAPTURED);
    lines.push("```");
    if (lesson.codeExplanation) {
      lines.push("");
      lines.push(lesson.codeExplanation);
    }
    lines.push("");
  }

  lines.push("## Practice task");
  lines.push(lesson.practiceTask || NOT_CAPTURED);
  lines.push("");

  if (lesson.filesChanged.length) {
    lines.push("## Files changed");
    for (const file of lesson.filesChanged) lines.push(`- ${file}`);
    lines.push("");
  }

  lines.push("## Review questions");
  for (const question of lesson.reviewQuestions) {
    lines.push(`- **Q:** ${question.question}`);
    lines.push(`  **Expected:** ${question.expectedAnswer}`);
    lines.push(`  **Your answer:** ${question.userAnswer || "(not yet answered)"}`);
  }

  return lines.join("\n").trimEnd();
}

export function lessonsToMarkdown(lessons: Lesson[]): string {
  return lessons.map(lessonToMarkdown).join("\n\n---\n\n");
}

export function lessonsToJson(lessons: Lesson[]): string {
  return JSON.stringify(lessons, null, 2);
}

function ankiField(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;")
    .replace(/\t/g, " ")
    .replace(/\r?\n/g, "<br>");
}

function ankiTag(text: string): string {
  return text.replace(/\s+/g, "_");
}

function lessonToAnkiNotes(lesson: Lesson): string[] {
  const tags = [
    "fixmind",
    ...lesson.concepts.slice(0, 3).map(ankiTag),
    ...(lesson.mistakePattern ? [ankiTag(lesson.mistakePattern)] : []),
    `fixmind-${lesson.id.slice(0, 8)}`,
  ]
    .filter(Boolean)
    .join(" ");

  return lesson.reviewQuestions.map((question) => {
    const front = ankiField(question.question);
    const backParts = [
      ankiField(question.expectedAnswer),
      `<b>${ankiField(lesson.title)}</b>`,
      ankiField(lesson.takeaway ?? lesson.fixSummary),
    ];
    if (lesson.whenNotApplicable) backParts.push(`Scope: ${ankiField(lesson.whenNotApplicable)}`);
    return `${front}\t${backParts.join("<br><br>")}\t${tags}`;
  });
}

export function lessonsToAnki(lessons: Lesson[]): string {
  const notes = lessons.flatMap(lessonToAnkiNotes);
  if (notes.length === 0) return "";
  return ["#separator:Tab", "#html:true", ...notes].join("\n");
}

function isoDay(value: string): string {
  return new Date(value).toISOString().slice(0, 10);
}
