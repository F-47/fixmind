import { createElement, type ReactNode } from "react";
import { DOCS, type DocSection, type SearchDoc } from "./docs-data";

export type SearchResult = {
  doc: SearchDoc;
  section: DocSection;
  score: number;
};

const LOW_SIGNAL_TERMS = new Set([
  "fixmind",
  "npx",
  "npm",
  "run",
  "use",
  "setup",
  "docs",
  "doc",
  "the",
  "and",
  "for",
  "with",
  "from",
  "to",
  "in",
  "on",
  "of",
]);

export function normalizeSearchQuery(query: string): string[] {
  return query.toLowerCase().trim().split(/\s+/).filter(Boolean);
}

export function highlightText(text: string, query: string): ReactNode {
  const trimmed = query.trim();
  if (!trimmed) return text;

  const terms = normalizeSearchQuery(trimmed);
  if (terms.length === 0) return text;

  const pattern = new RegExp(`(${terms.map(escapeRegex).join("|")})`, "ig");
  const parts = text.split(pattern);

  return parts.map((part, index) => {
    const key = `${part}-${index}`;
    if (terms.some((term) => part.toLowerCase() === term.toLowerCase())) {
      return createElement(
        "mark",
        {
          key,
          className:
            "rounded bg-accent px-1 text-bg ring-1 ring-accent/70 shadow-[0_0_0_1px_rgba(0,0,0,0.04)]",
        },
        part,
      );
    }

    return createElement("span", { key }, part);
  });
}

export function searchDocs(query: string): SearchResult[] {
  const trimmed = query.trim();
  if (!trimmed) {
    return [];
  }

  const terms = normalizeSearchQuery(trimmed);
  if (terms.length === 0) return [];

  const hasHighSignalTerm = terms.some((term) => !isLowSignalTerm(term));
  const minimumScore = hasHighSignalTerm ? 18 : 8;

  return DOCS.map((doc) => selectSectionMatch(doc, terms))
    .filter((result) => result.score >= minimumScore)
    .sort((a, b) => b.score - a.score);
}

function selectSectionMatch(doc: SearchDoc, terms: string[]): SearchResult {
  const ranked = doc.sections
    .map((section) => ({ section, score: scoreSection(section, terms) }))
    .sort((a, b) => b.score - a.score);

  const best = ranked[0];
  return {
    doc,
    section: best && best.score > 0 ? best.section : doc.sections[0],
    score: best && best.score > 0 ? scoreDoc(doc, terms) + best.score : scoreDoc(doc, terms),
  };
}

function scoreDoc(doc: SearchDoc, terms: string[]): number {
  if (terms.length === 0) return 0;

  const title = doc.title.toLowerCase();
  const summary = doc.summary.toLowerCase();
  const keywords = doc.keywords.map((keyword) => keyword.toLowerCase());
  let score = 0;

  for (const term of terms) {
    const lowSignal = isLowSignalTerm(term);
    const titleBonus = lowSignal ? 12 : 18;
    const summaryBonus = lowSignal ? 6 : 10;
    const searchTextBonus = lowSignal ? 1 : 4;

    score += scoreText(title, term, {
      exactBonus: titleBonus,
      prefixBonus: lowSignal ? 4 : 8,
      allowSubstring: false,
    });
    score += scoreText(summary, term, {
      exactBonus: summaryBonus,
      prefixBonus: lowSignal ? 2 : 3,
      allowSubstring: false,
    });
    score += scoreKeywords(keywords, term) * (lowSignal ? 0.7 : 1);
    score +=
      scoreText(doc.searchText, term, {
        exactBonus: searchTextBonus,
        prefixBonus: 1,
        allowSubstring: term.length >= 5,
      }) * (lowSignal ? 0.4 : 1);
  }

  if (terms.every((term) => hasWholeWord(doc.searchText, term))) {
    score += 10;
  }

  return score;
}

function scoreSection(section: DocSection, terms: string[]): number {
  if (terms.length === 0) return 0;

  const title = section.title.toLowerCase();
  let score = 0;

  for (const term of terms) {
    const lowSignal = isLowSignalTerm(term);
    score += scoreText(title, term, {
      exactBonus: lowSignal ? 14 : 20,
      prefixBonus: lowSignal ? 5 : 8,
      allowSubstring: false,
    });
    score +=
      scoreText(section.searchText, term, {
        exactBonus: lowSignal ? 3 : 6,
        prefixBonus: lowSignal ? 1 : 2,
        allowSubstring: term.length >= 5,
      }) * (lowSignal ? 0.5 : 1);
  }

  if (terms.every((term) => hasWholeWord(section.searchText, term))) {
    score += 10;
  }

  return score;
}

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function scoreText(
  text: string,
  term: string,
  options: { exactBonus: number; prefixBonus: number; allowSubstring: boolean },
): number {
  if (!term) return 0;

  const normalized = text.toLowerCase();
  const exact = normalized === term;
  const prefix = normalized.startsWith(term);
  const wholeWordCount = countWholeWordMatches(normalized, term);

  if (exact) return options.exactBonus + 6;

  let score = 0;
  if (prefix) score += options.prefixBonus;
  if (wholeWordCount > 0) score += options.exactBonus + Math.min(wholeWordCount - 1, 2);
  if (score === 0 && options.allowSubstring && normalized.includes(term)) {
    score += 1;
  }

  return score;
}

function scoreKeywords(keywords: string[], term: string): number {
  let score = 0;
  for (const keyword of keywords) {
    if (keyword === term) {
      score += 14;
      continue;
    }

    if (keyword.startsWith(term)) {
      score += 8;
      continue;
    }

    if (hasWholeWord(keyword, term)) {
      score += 10;
    }
  }
  return score;
}

function hasWholeWord(text: string, term: string): boolean {
  if (!term) return false;
  const pattern = new RegExp(`\\b${escapeRegex(term)}\\b`, "i");
  return pattern.test(text);
}

function countWholeWordMatches(text: string, term: string): number {
  if (!term) return 0;
  const pattern = new RegExp(`\\b${escapeRegex(term)}\\b`, "gi");
  return text.match(pattern)?.length ?? 0;
}

function isLowSignalTerm(term: string): boolean {
  return term.length <= 2 || LOW_SIGNAL_TERMS.has(term);
}
