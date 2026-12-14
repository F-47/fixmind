export function normalizeText(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

export function overlapCount(left: Set<string>, right: Set<string>): number {
  let count = 0;
  for (const value of right) {
    if (left.has(value)) count += 1;
  }
  return count;
}

export function significantWords(value: string): Set<string> {
  return new Set(
    normalizeText(value)
      .split(" ")
      .filter((term) => term.length > 3),
  );
}
