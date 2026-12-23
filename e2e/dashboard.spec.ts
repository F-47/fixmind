import { backlog, expect, test } from "./fixtures";

test("the dashboard refuses to load lessons without the session token", async ({
  page,
  dashboard,
}) => {
  const server = await dashboard({ lessons: backlog(2) });

  await page.goto(server.url);

  await expect(page.getByText(/Unauthorized/)).toBeVisible();
  await expect(page.getByText("Backlog lesson 1")).toHaveCount(0);
});

test("spreading the backlog leaves today's share due and survives a reload", async ({
  page,
  dashboard,
}) => {
  const server = await dashboard({ lessons: backlog(12), dailyLimit: 5 });
  await server.open(page);

  await expect(page.getByText("12 lessons due for review")).toBeVisible();
  await expect(page.getByText("Today: 0 of 5 reviewed.")).toBeVisible();

  await page.getByRole("button", { name: "Spread the other 7 over the next 2 days" }).click();

  await expect(page.getByText("Moved 7 lessons over the next 2 days.")).toBeVisible();
  await expect(page.getByText("5 lessons due for review")).toBeVisible();

  await page.reload();
  await expect(page.getByText("5 lessons due for review")).toBeVisible();
  await expect(page.getByRole("button", { name: /Spread the other/ })).toHaveCount(0);
});

test("practice stops at the daily limit set in Settings and can keep going", async ({
  page,
  dashboard,
}) => {
  const server = await dashboard({ lessons: backlog(4) });
  await server.open(page, "/settings");

  const limit = page.getByLabel("Lessons per day");
  await limit.fill("2");
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText("Saved.")).toBeVisible();

  await page.getByRole("link", { name: /Practice/ }).click();
  for (const step of [1, 2]) {
    await expect(page.getByText(`Question ${step} of 2.`)).toBeVisible();
    await page.getByLabel("Your answer").fill("The runtime didn't behave as assumed");
    await page.getByRole("button", { name: "Reveal answer" }).click();
    await page.getByRole("button", { name: "Nailed it" }).click();
  }

  await expect(page.getByRole("heading", { name: "Today’s practice is done" })).toBeVisible();
  await expect(page.getByText("2 more lessons are due.", { exact: false })).toBeVisible();

  await page.getByRole("button", { name: "Keep going (2 more)" }).click();
  await expect(page.getByText("Question 1 of 2.")).toBeVisible();
});

test("a repeated mistake pattern is flagged and links back to the earlier lesson", async ({
  page,
  dashboard,
}) => {
  const server = await dashboard({
    lessons: [
      {
        title: "Timer kept running after unmount",
        mistakePattern: "Missing cleanup",
        dueInDays: 5,
      },
      {
        title: "Listener leaked on route change",
        mistakePattern: "missing cleanups",
        dueInDays: 5,
      },
    ],
  });
  await server.open(page);

  await page.getByRole("button", { name: "Listener leaked on route change", exact: true }).click();

  await expect(page.getByRole("heading", { name: "You’ve hit this before" })).toBeVisible();
  await expect(page.getByText("Repeat", { exact: true })).toBeVisible();

  await page.getByRole("button", { name: "Timer kept running after unmount", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Timer kept running after unmount" }),
  ).toBeVisible();
  await expect(page.getByRole("heading", { name: "You’ve hit this before" })).toHaveCount(0);
});

test("deleting a lesson asks first, explains the effect, and removes it for good", async ({
  page,
  dashboard,
}) => {
  const server = await dashboard({
    lessons: [
      { title: "Keep this lesson", dueInDays: 3 },
      { title: "Delete this one", dueInDays: 3 },
    ],
  });
  await server.open(page);

  await page.getByRole("button", { name: "Delete Delete this one" }).click();
  const dialog = page.getByRole("dialog", { name: "Delete this lesson?" });
  await expect(dialog).toContainText("This can’t be undone.");
  await dialog.getByRole("button", { name: "Delete" }).click();

  await expect(page.getByRole("button", { name: "Delete this one", exact: true })).toHaveCount(0);
  await page.reload();
  await expect(page.getByRole("button", { name: "Keep this lesson", exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Delete this one", exact: true })).toHaveCount(0);
});

test("the review box text and the Show button share one baseline", async ({ page, dashboard }) => {
  const server = await dashboard({ lessons: backlog(3) });
  await server.open(page);

  const heading = page.getByRole("heading", { name: "3 lessons due for review" });
  const show = page.getByRole("button", { name: "Show" });
  await expect(heading).toBeVisible();

  const baseline = (locator: typeof heading) =>
    locator.evaluate((element) => {
      const textNode = [...element.childNodes].find(
        (node) => node.nodeType === Node.TEXT_NODE && node.textContent?.trim(),
      );
      if (!textNode) throw new Error("No text in element");
      const range = document.createRange();
      range.selectNodeContents(textNode);
      const box = range.getBoundingClientRect();
      const context = document.createElement("canvas").getContext("2d");
      if (!context) throw new Error("No canvas context");
      context.font = getComputedStyle(element).font;
      return box.top + context.measureText(textNode.textContent ?? "").fontBoundingBoxAscent;
    });

  expect(Math.abs((await baseline(heading)) - (await baseline(show)))).toBeLessThan(1);
});
