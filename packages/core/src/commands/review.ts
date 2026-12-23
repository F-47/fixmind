import { stdin, stdout } from "node:process";
import { intro, log, note, outro, select, text } from "@clack/prompts";
import { common, unwrap } from "../cli-utils.js";
import { readConfig } from "../config.js";
import type { Lessons } from "../lessons/index.js";
import { remainingToday, startOfLocalDay } from "../review-plan.js";
import type { LessonReader } from "../storage/index.js";
import type { Understanding } from "../types.js";
import type { CommandDefinition } from "./registry.js";

function spreadBacklog(lessons: Lessons): void {
  const dailyLimit = readConfig().dailyReviewLimit;
  const { changes, days } = lessons.spreadBacklog(dailyLimit);
  console.log(
    changes.length === 0
      ? "Nothing to spread: today's share already covers every due lesson."
      : `Moved ${changes.length} lesson(s) over the next ${days} day(s), ${dailyLimit} a day.`,
  );
}

async function review(
  store: LessonReader,
  lessons: Lessons,
  options: Record<string, string | boolean>,
): Promise<void> {
  if (options.spread === true) {
    spreadBacklog(lessons);
    return;
  }
  if (!stdin.isTTY || !stdout.isTTY) {
    throw new Error("The review command requires an interactive terminal.");
  }
  const due = store.due();
  if (due.length === 0) {
    console.log("No lessons are due for review.");
    return;
  }

  const dailyLimit = readConfig().dailyReviewLimit;
  const left = remainingToday(dailyLimit, store.reviewsSince(startOfLocalDay(new Date())));
  const session = options.all === true ? due : due.slice(0, left);
  if (session.length === 0) {
    console.log(
      `You've reached today's limit of ${dailyLimit} reviews. Run \`fixmind review --all\` to keep going.`,
    );
    return;
  }

  intro("Review learning lessons", common);
  log.info(
    session.length < due.length
      ? `${due.length} lesson(s) due. Reviewing ${session.length} today (limit ${dailyLimit}).`
      : `${due.length} lesson(s) due.`,
    common,
  );
  for (const lesson of session) {
    note(
      `Problem: ${lesson.problem}\nTakeaway: ${lesson.takeaway ?? lesson.fixSummary}`,
      lesson.title,
      common,
    );
    const answers: Record<string, string> = {};
    for (const question of lesson.reviewQuestions) {
      const answer = unwrap(
        await text({
          message: `${question.question}\nYour answer (or "skip")`,
          ...common,
        }),
      );
      if (answer.toLocaleLowerCase() === "skip") continue;
      answers[question.id] = answer;
      log.info(`Expected: ${question.expectedAnswer}`, common);
    }
    const understanding = await askUnderstanding();
    const updated = lessons.review(lesson.id, answers, understanding);
    log.info(`Review saved. Next review: ${updated.nextReviewAt}`, common);
  }
  outro("Review session complete.", common);
}

async function askUnderstanding(): Promise<Understanding> {
  return unwrap(
    await select({
      message: "How well do you understand this lesson now?",
      options: [
        {
          value: "understood",
          label: "I understand it",
          hint: "I can explain the rule and apply it elsewhere.",
        },
        {
          value: "partial",
          label: "I partly understand it",
          hint: "I get the shape but still need practice.",
        },
        {
          value: "copied_blindly",
          label: "I need more practice",
          hint: "I can repeat the fix but not generalize it yet.",
        },
      ],
      initialValue: "partial",
      ...common,
    }),
  );
}

export const reviewCommand: CommandDefinition = {
  names: ["review"],
  usage: [
    "  fixmind review [--all]",
    "  fixmind review --spread  (spread overdue lessons over the coming days)",
  ],
  kind: "store",
  run: ({ store, lessons, options }) => review(store, lessons, options),
};
