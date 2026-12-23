import { describe, expect, it } from "vitest";
import {
  buildMultipleChoiceOptions,
  buildPracticeCard,
  byDueDate,
  getPracticeLessons,
  hasMultipleChoiceLesson,
  multipleChoiceLessons,
  scorePracticeResult,
} from "@/lib/practice";
import { scoreDistractorCandidates } from "@/lib/practice-distractors";
import { normalizeText, overlapCount, significantWords } from "@/lib/practice-text";
import { makeData, makeLesson } from "../fixtures";

function pool(size: number) {
  return Array.from({ length: size }, (_, index) =>
    makeLesson({
      id: `pool-${index}`,
      mistakePattern: index % 2 ? "Stale closure" : "Missing cleanup",
      concepts: [`concept ${index % 5}`],
      filesChanged: [`src/feature-${index % 7}/file.ts`],
    }),
  );
}

describe("practice text helpers", () => {
  it("normalizes text to lowercase words", () => {
    expect(normalizeText("  Revoke the Object-URL!  ")).toBe("revoke the object url");
  });

  it("keeps only words longer than three letters and counts overlaps", () => {
    const left = significantWords("Revoke the object URL on unmount");
    expect([...left]).toEqual(["revoke", "object", "unmount"]);
    expect(overlapCount(left, significantWords("unmount and revoke"))).toBe(2);
  });
});

describe("distractor scoring", () => {
  it("skips the lesson itself, superseded lessons, the correct answer and duplicates", () => {
    const lesson = makeLesson({ id: "self" });
    const correct = lesson.reviewQuestions[0].expectedAnswer;
    const duplicateAnswer = "Clean up the timer when the component unmounts";
    const lessons = [
      lesson,
      makeLesson({ id: "superseded", status: "superseded" }),
      makeLesson({
        id: "same-as-correct",
        reviewQuestions: [
          { id: "x", question: "?", expectedAnswer: correct, status: "unanswered" },
        ],
      }),
      makeLesson({
        id: "dup-a",
        reviewQuestions: [
          { id: "a", question: "?", expectedAnswer: duplicateAnswer, status: "unanswered" },
        ],
      }),
      makeLesson({
        id: "dup-b",
        reviewQuestions: [
          { id: "b", question: "?", expectedAnswer: `${duplicateAnswer}.`, status: "unanswered" },
        ],
      }),
    ];

    const scored = scoreDistractorCandidates(correct, lesson, lessons);

    expect(scored.map((item) => item.candidate.id)).toEqual(["dup-a"]);
  });

  it("ranks candidates with the same mistake pattern first", () => {
    const lesson = makeLesson({ id: "self", mistakePattern: "Stale closure" });
    const related = makeLesson({ id: "related", mistakePattern: "stale closure" });
    const unrelated = makeLesson({ id: "unrelated", mistakePattern: "Off-by-one" });

    const scored = scoreDistractorCandidates(lesson.reviewQuestions[0].expectedAnswer, lesson, [
      unrelated,
      related,
      lesson,
    ]);

    expect(scored[0].candidate.id).toBe("related");
  });
});

describe("practice cards", () => {
  it("builds a multiple-choice card with the correct answer among three or four options", () => {
    const lessons = pool(6);
    const card = buildPracticeCard(lessons[0], lessons, "mcq");

    expect(card.mode).toBe("mcq");
    expect(card.options.length).toBeGreaterThanOrEqual(3);
    expect(card.options.length).toBeLessThanOrEqual(4);
    expect(card.options).toContain(lessons[0].reviewQuestions[0].expectedAnswer);
    expect(card.prompt).toBe("Which answer best matches the fix?");
  });

  it("falls back to free response when there aren't enough distinct wrong answers", () => {
    const lessons = pool(2);
    const card = buildPracticeCard(lessons[0], lessons, "mcq");

    expect(card.mode).toBe("free");
    expect(card.options).toEqual([]);
    expect(card.prompt).toBe("What caused the bug in Missing cleanup?");
  });

  it("alternates question types in mixed mode by review count", () => {
    const lessons = pool(6);
    expect(buildPracticeCard({ ...lessons[0], reviewCount: 0 }, lessons, "mixed").mode).toBe(
      "free",
    );
    expect(buildPracticeCard({ ...lessons[0], reviewCount: 1 }, lessons, "mixed").mode).toBe("mcq");
  });

  it("uses the takeaway as the question when a lesson has no review questions", () => {
    const lesson = makeLesson({ reviewQuestions: [], takeaway: "Always clean up timers." });
    const card = buildPracticeCard(lesson, [lesson], "free");

    expect(card.question.question).toBe(lesson.title);
    expect(card.question.expectedAnswer).toBe("Always clean up timers.");
  });

  it("shuffles options the same way every time", () => {
    const lessons = pool(6);
    const answer = lessons[0].reviewQuestions[0].expectedAnswer;
    expect(buildMultipleChoiceOptions(answer, lessons[0], lessons)).toEqual(
      buildMultipleChoiceOptions(answer, lessons[0], lessons),
    );
    expect(buildMultipleChoiceOptions("   ", lessons[0], lessons)).toEqual({ options: [] });
  });

  it("agrees with the full card builder about which lessons can be multiple choice", () => {
    const lessons = [...pool(5), makeLesson({ reviewQuestions: [], takeaway: "", fixSummary: "" })];

    const eligible = multipleChoiceLessons(lessons, lessons).map((lesson) => lesson.id);
    const fromCards = lessons
      .filter((lesson) => buildPracticeCard(lesson, lessons, "mcq").mode === "mcq")
      .map((lesson) => lesson.id);

    expect(eligible).toEqual(fromCards);
    expect(hasMultipleChoiceLesson(lessons, lessons)).toBe(true);
    expect(hasMultipleChoiceLesson(pool(2), pool(2))).toBe(false);
  });

  it("checks multiple-choice eligibility for hundreds of lessons quickly", () => {
    const lessons = pool(400);

    const started = performance.now();
    multipleChoiceLessons(lessons, lessons);
    hasMultipleChoiceLesson(lessons, lessons);

    expect(performance.now() - started).toBeLessThan(500);
  });
});

describe("practice ordering and scoring", () => {
  it("orders due lessons oldest first, then by review count, then by title", () => {
    const later = makeLesson({ id: "later", nextReviewAt: "2026-06-05T00:00:00Z" });
    const earlierFew = makeLesson({
      id: "b",
      title: "B",
      nextReviewAt: "2026-06-01T00:00:00Z",
      reviewCount: 1,
    });
    const earlierMany = makeLesson({
      id: "a",
      title: "A",
      nextReviewAt: "2026-06-01T00:00:00Z",
      reviewCount: 3,
    });

    const ordered = getPracticeLessons(makeData([], { due: [later, earlierFew, earlierMany] }));

    expect(ordered.map((lesson) => lesson.id)).toEqual(["a", "b", "later"]);
    expect([earlierMany, earlierFew].sort(byDueDate)[0].id).toBe("a");
  });

  it("scores exact, overlapping and empty answers", () => {
    const correct = "Revoke the object URL when the component unmounts";
    expect(scorePracticeResult(correct, correct)).toBe("understood");
    expect(scorePracticeResult("revoke it when the component unmounts", correct)).toBe("partial");
    expect(scorePracticeResult("restart the server", correct)).toBe("copied_blindly");
    expect(scorePracticeResult("  ", correct)).toBe("copied_blindly");
  });
});
