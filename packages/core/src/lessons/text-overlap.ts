export function normalizeForComparison(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

// Words longer than 3 characters carry most of the meaning of a sentence;
// short connectors (the, and, was, for...) inflate overlap artificially.
export function significantWords(value: string): Set<string> {
  return new Set(
    normalizeForComparison(value)
      .split(" ")
      .filter((word) => word.length > 3),
  );
}

// Fraction of `a`'s significant words that also appear in `b` - high values
// mean `a` is mostly a reshuffling of `b`'s vocabulary rather than new content.
export function overlapRatio(a: string, b: string): number {
  const wordsA = significantWords(a);
  if (wordsA.size === 0) return 0;
  const wordsB = significantWords(b);
  let shared = 0;
  for (const word of wordsA) if (wordsB.has(word)) shared++;
  return shared / wordsA.size;
}
