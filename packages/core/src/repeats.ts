import type { Lesson } from "./types.js";

const LEGACY_AUTOFILL_GUESSES: ReadonlyArray<{ pattern: string; concepts: string[] }> = [
  { pattern: "Hydration timing", concepts: ["Hydration", "SSR"] },
  { pattern: "Async timing", concepts: ["Async control flow", "Race conditions"] },
  { pattern: "Stale closure", concepts: ["React hooks", "Dependencies"] },
  { pattern: "Off-by-one", concepts: ["Boundaries", "Pagination"] },
  { pattern: "Null guard", concepts: ["Nullability", "Guard clauses"] },
  { pattern: "Stacking context", concepts: ["CSS stacking", "Pointer events"] },
  { pattern: "Input validation", concepts: ["Validation", "Form data"] },
  { pattern: "Wrong runtime boundary", concepts: ["Client/server boundary", "Runtime split"] },
];

export function hasGuessedPattern(lesson: Lesson): boolean {
  const key = patternKey(lesson.mistakePattern);
  const concepts = normalizedSet(lesson.concepts);
  return LEGACY_AUTOFILL_GUESSES.some(
    (guess) =>
      patternKey(guess.pattern) === key &&
      guess.concepts.length === concepts.size &&
      guess.concepts.every((concept) => concepts.has(concept.toLowerCase())),
  );
}

function repeatKey(lesson: Lesson): string {
  if (lesson.status !== "active" || hasGuessedPattern(lesson)) return "";
  return patternKey(lesson.mistakePattern);
}

function normalizedSet(values: readonly string[]): Set<string> {
  return new Set(values.map((value) => value.trim().toLowerCase()).filter(Boolean));
}

export function patternKey(pattern: string | undefined): string {
  return (pattern ?? "")
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(Boolean)
    .map((word) =>
      word.length > 3 && word.endsWith("s") && !word.endsWith("ss") ? word.slice(0, -1) : word,
    )
    .join(" ");
}

export function earlierRepeats(lesson: Lesson, lessons: readonly Lesson[]): Lesson[] {
  const key = repeatKey(lesson);
  if (!key) return [];
  return lessons
    .filter(
      (other) => other.id !== lesson.id && isEarlier(other, lesson) && repeatKey(other) === key,
    )
    .sort(byCreatedAt);
}

export function repeatsByLesson(lessons: readonly Lesson[]): Map<string, string[]> {
  const groups = new Map<string, Lesson[]>();
  for (const lesson of lessons) {
    const key = repeatKey(lesson);
    if (!key) continue;
    const group = groups.get(key);
    if (group) group.push(lesson);
    else groups.set(key, [lesson]);
  }

  const repeats = new Map<string, string[]>();
  for (const group of groups.values()) {
    const ordered = group.sort(byCreatedAt);
    ordered.forEach((lesson, index) => {
      if (index > 0)
        repeats.set(
          lesson.id,
          ordered.slice(0, index).map((earlier) => earlier.id),
        );
    });
  }
  return repeats;
}

export function formatRepeatNotice(pattern: string | undefined, repeats: Lesson[]): string[] {
  const shown = repeats.slice(-3);
  return [
    `Repeat: the mistake pattern "${pattern}" appeared in ${repeats.length} earlier lesson(s). They are due for review again now:`,
    ...shown.map((earlier) => `- ${earlier.title} (${earlier.id})`),
    ...(repeats.length > shown.length ? [`- and ${repeats.length - shown.length} more`] : []),
  ];
}

function isEarlier(a: Lesson, b: Lesson): boolean {
  return byCreatedAt(a, b) < 0;
}

function byCreatedAt(a: Lesson, b: Lesson): number {
  return Date.parse(a.createdAt) - Date.parse(b.createdAt) || a.id.localeCompare(b.id);
}
