import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { PracticePage } from "@/components/practice/PracticePage";
import { installFakeApi, renderPage } from "../fake-api";
import { makeData, makeLesson } from "../fixtures";

function dueLessons(count: number) {
  return Array.from({ length: count }, (_, index) =>
    makeLesson({
      id: `due-${String(index).padStart(2, "0")}`,
      nextReviewAt: new Date(Date.UTC(2026, 0, 1 + index)).toISOString(),
    }),
  );
}

function renderPractice() {
  return renderPage("/practice", { "/practice": <PracticePage />, "/": <p>Home page</p> });
}

describe("practice page", () => {
  it("serves only what is left of today's limit", async () => {
    const lessons = dueLessons(30);
    installFakeApi(makeData(lessons, { dailyLimit: 20, reviewedToday: 5 }));

    renderPractice();

    expect(await screen.findByText(/Question 1 of 15\./)).toBeInTheDocument();
  });

  it("moves to the next card after a free-response self-check", async () => {
    const user = userEvent.setup();
    const lessons = dueLessons(3);
    const api = installFakeApi(makeData(lessons, { dailyLimit: 20 }));
    renderPractice();

    await screen.findByText(/Question 1 of 3\./);
    await user.type(screen.getByLabelText("Your answer"), "Clean it up on unmount");
    await user.click(screen.getByRole("button", { name: /Reveal answer/ }));
    await user.click(screen.getByRole("button", { name: /Nailed it/ }));

    expect(await screen.findByText(/Question 2 of 3\./)).toBeInTheDocument();
    expect(api.calls).toContainEqual(
      expect.objectContaining({
        method: "POST",
        path: "/api/lessons/due-00/review",
        body: { answers: { "due-00-q1": "Clean it up on unmount" }, understanding: "understood" },
      }),
    );
  });

  it("shows the daily goal screen once the limit is used up, and keeps going on request", async () => {
    const user = userEvent.setup();
    installFakeApi(makeData(dueLessons(30), { dailyLimit: 20, reviewedToday: 20 }));
    renderPractice();

    expect(await screen.findByRole("heading", { name: "Today’s practice is done" })).toBeVisible();
    expect(screen.getByText(/already reached today's limit of 20 reviews/)).toBeVisible();
    expect(screen.getByText(/30 more lessons are due/)).toBeVisible();

    await user.click(screen.getByRole("button", { name: "Keep going (20 more)" }));

    expect(await screen.findByText(/Question 1 of 20\./)).toBeInTheDocument();
  });

  it("says when nothing is due", async () => {
    installFakeApi(makeData([makeLesson()], { due: [] }));
    renderPractice();

    expect(
      await screen.findByRole("heading", { name: "Nothing to practice right now" }),
    ).toBeVisible();
  });
});
