const STOPWORDS = new Set([
  "this",
  "that",
  "these",
  "those",
  "with",
  "from",
  "into",
  "when",
  "while",
  "your",
  "their",
  "there",
  "then",
  "than",
  "they",
  "them",
  "also",
  "just",
  "only",
  "over",
  "about",
  "before",
  "after",
  "because",
  "since",
  "instead",
  "rather",
  "which",
  "where",
  "what",
  "were",
  "been",
  "being",
  "would",
  "could",
  "should",
  "will",
  "wont",
  "cant",
  "dont",
  "each",
  "every",
  "same",
  "still",
  "does",
  "doesn",
  "have",
  "having",
  "more",
  "most",
  "some",
  "such",
  "very",
  "onto",
  "upon",
]);

function significantWords(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .split(" ")
    .filter((word) => word.length > 3 && !STOPWORDS.has(word));
}

export interface RecallCoverage {
  ratio: number;
  missingTerms: string[];
  hasSignal: boolean;
}

// Compares wording, not meaning: a low ratio is a nudge to re-read, not a wrong answer.
export function recallCoverage(answer: string, reference: string): RecallCoverage {
  const referenceWords = [...new Set(significantWords(reference))];
  if (referenceWords.length < 3) return { ratio: 1, missingTerms: [], hasSignal: false };

  const answerWords = new Set(significantWords(answer));
  const missingTerms = referenceWords.filter((word) => !answerWords.has(word));
  const ratio = (referenceWords.length - missingTerms.length) / referenceWords.length;
  return { ratio, missingTerms, hasSignal: true };
}
