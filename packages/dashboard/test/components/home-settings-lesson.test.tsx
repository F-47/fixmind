import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { HomePage } from "@/components/home/HomePage";
import { LessonRoutePage } from "@/components/lesson/LessonRoutePage";
import { SettingsPage } from "@/components/settings/SettingsPage";
import { installFakeApi, renderPage } from "../fake-api";
import { makeData, makeLesson } from "../fixtures";

function manyDue(count: number) {
  return Array.from({ length: count }, (_, index) =>
    makeLesson({ id: `due-${index}`, title: `Due lesson ${index}` }),
  );
}

describe("home page review box", () => {
  it("shows today's progress and spreads the rest of the backlog", async () => {
    const user = userEvent.setup();
    const api = installFakeApi(makeData(manyDue(25), { dailyLimit: 10, reviewedToday: 2 }));
    renderPage("/", { "/": <HomePage /> });

    expect(await screen.findByText("25 lessons due for review")).toBeVisible();
    expect(screen.getByText(/Today: 2 of 10 reviewed\./)).toBeVisible();

    await user.click(
      screen.getByRole("button", { name: "Spread the other 17 over the next 2 days" }),
    );

    expect(await screen.findByText("Moved 17 lessons over the next 2 days.")).toBeVisible();
    expect(await screen.findByText("8 lessons due for review")).toBeVisible();
    expect(api.calls).toContainEqual(
      expect.objectContaining({ method: "POST", path: "/api/review/spread" }),
    );
  });

  it("hides the spread action when today's share covers everything due", async () => {
    installFakeApi(makeData(manyDue(3), { dailyLimit: 10 }));
    renderPage("/", { "/": <HomePage /> });

    await screen.findByText("3 lessons due for review");
    expect(screen.queryByRole("button", { name: /Spread the other/ })).not.toBeInTheDocument();
  });

  it("lists the due lessons when Show is pressed", async () => {
    const user = userEvent.setup();
    installFakeApi(makeData(manyDue(2)));
    renderPage("/", { "/": <HomePage /> });

    const show = await screen.findByRole("button", { name: "Show" });
    await user.click(show);

    expect(screen.getByRole("button", { name: "Hide" })).toHaveAttribute("aria-expanded", "true");
    expect(screen.getAllByText("Due lesson 0").length).toBeGreaterThan(1);
  });

  it("explains a delete in the confirmation dialog before removing the lesson", async () => {
    const user = userEvent.setup();
    const lesson = makeLesson({ id: "doomed", title: "Doomed lesson" });
    const api = installFakeApi(makeData([lesson], { due: [] }));
    renderPage("/", { "/": <HomePage /> });

    await user.click(await screen.findByRole("button", { name: "Delete Doomed lesson" }));
    const dialog = screen.getByRole("dialog", { name: "Delete this lesson?" });
    expect(dialog).toHaveAccessibleDescription(/removed from your other devices/);

    await user.click(within(dialog).getByRole("button", { name: "Delete" }));

    expect(api.calls).toContainEqual({
      method: "DELETE",
      path: "/api/lessons/doomed",
      body: undefined,
    });
  });
});

describe("settings page", () => {
  it("validates and saves the daily limit", async () => {
    const user = userEvent.setup();
    const api = installFakeApi(makeData([makeLesson()]));
    renderPage("/settings", { "/settings": <SettingsPage /> });

    const input = await screen.findByLabelText("Lessons per day");
    const save = screen.getByRole("button", { name: "Save" });
    expect(input).toHaveValue(20);
    expect(save).toBeDisabled();

    await user.clear(input);
    await user.type(input, "0");
    expect(screen.getByText("Enter a whole number from 1 to 500.")).toBeVisible();
    expect(save).toBeDisabled();

    await user.clear(input);
    await user.type(input, "35");
    await user.click(save);

    expect(await screen.findByText("Saved.")).toBeVisible();
    expect(api.data.review.dailyLimit).toBe(35);
  });
});

describe("lesson page", () => {
  const first = makeLesson({
    id: "first",
    title: "First cleanup bug",
    mistakePattern: "Missing cleanup",
    displayPattern: "Missing cleanup",
  });
  const repeat = makeLesson({
    id: "repeat",
    title: "Cleanup bug again",
    mistakePattern: "Missing cleanup",
    displayPattern: "Missing cleanup",
    repeatOf: ["first"],
  });
  const routes = { "/lessons/:lessonId": <LessonRoutePage />, "/": <p>Home page</p> };

  it("marks a repeat and links to the earlier lessons", async () => {
    installFakeApi(makeData([first, repeat], { due: [] }));
    renderPage("/lessons/repeat", routes);

    expect(await screen.findByRole("heading", { name: "You’ve hit this before" })).toBeVisible();
    expect(screen.getByText("Repeat")).toBeVisible();
    expect(screen.getByRole("button", { name: "First cleanup bug" })).toBeVisible();
  });

  it("hides earlier repeats while reviewing so they don't give the answer away", async () => {
    installFakeApi(makeData([first, repeat], { due: [] }));
    renderPage("/lessons/repeat?review=1", routes);

    await screen.findByRole("heading", { name: "Cleanup bug again" });
    expect(
      screen.queryByRole("heading", { name: "You’ve hit this before" }),
    ).not.toBeInTheDocument();
  });

  it("shows no repeat section for a first occurrence", async () => {
    installFakeApi(makeData([first, repeat], { due: [] }));
    renderPage("/lessons/first", routes);

    await screen.findByRole("heading", { name: "First cleanup bug" });
    expect(screen.queryByText("Repeat")).not.toBeInTheDocument();
  });
});
