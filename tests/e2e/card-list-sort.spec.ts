import { expect, type Page, test } from "@playwright/test";
import { CardStore } from "../../src/core/storage/cardStore";
import { openDatabase } from "../../src/core/storage/db";
import { seedTask } from "../../src/core/tasks/seedTask";
import { TaskService } from "../../src/core/tasks/taskService";
import * as m from "../../src/shared/i18n/messages.generated";
import { scratchDir } from "../helpers/scratchDirs";
import { launchApp } from "./launch";
import { pagerAt, shownCard, stageAtRest } from "./stack";
import { pressWindowKey } from "./windowKeys";

// Two asks, through the window's own controls: sort the open cards by date,
// with the usual order kept as the default, and bring cards put aside back
// from a visible button, one at a time and all at once.

type Seed = {
  readonly task: string;
  readonly title: string;
  /** The task's priority: 0 is urgent, 3 is low. */
  readonly priority: number;
  /** Minutes before launch the card arrived. */
  readonly ago: number;
  readonly note?: true;
  readonly aside?: true;
};

const PAYMENTS = "Which payment methods should the first release take?";
const RATE = "Ship the rate limit fix today?";
const GUIDE = "Approve the outline for the setup guide";
const SPEED = "Publish the search speed measurements?";
const DOCS = "The docs site is updated";
const COLORS = "Keep the old color names for one release?";
const IMAGES = "Images load in half the time";

const OPEN: readonly Seed[] = [
  { task: "Write the setup guide", title: GUIDE, priority: 2, ago: 300 },
  { task: "Plan the payments work", title: PAYMENTS, priority: 0, ago: 45 },
  { task: "Fix the rate limit on search", title: RATE, priority: 1, ago: 180 },
  { task: "Measure search speed", title: SPEED, priority: 3, ago: 12 },
  { task: "Update the docs site", title: DOCS, priority: 2, ago: 90, note: true },
];
const AWAY: readonly Seed[] = [
  { task: "Tidy the color tokens", title: COLORS, priority: 2, ago: 240, aside: true },
  {
    task: "Try a faster image format",
    title: IMAGES,
    priority: 3,
    ago: 140,
    note: true,
    aside: true,
  },
];

const URGENT_FIRST = [PAYMENTS, RATE, GUIDE, SPEED, DOCS];
const NEWEST_FIRST = [SPEED, PAYMENTS, DOCS, RATE, GUIDE];
const OLDEST_FIRST = [GUIDE, RATE, DOCS, PAYMENTS, SPEED];

function seed(userDataDir: string, seeds: readonly Seed[]): void {
  const db = openDatabase(userDataDir);
  const tasks = new TaskService({ db, strict: true });
  const cards = new CardStore(db);
  const now = Date.now();
  for (const [index, row] of seeds.entries()) {
    const task = seedTask(tasks, { id: `task-${index}`, title: row.task, status: "idle" });
    tasks.updateFields(task.id, { priority: row.priority }, "host");
    cards.upsert({
      id: `card-${index}`,
      title: row.title,
      body: `<p>${row.title}</p>`,
      author: "crewmate",
      meta: "crewmate",
      taskId: task.id,
      // A crewmate card with buttons is 30, a note 15 (`cardPriority`, cardEmit.ts).
      priority: row.note ? 15 : 30,
      status: "ready",
      actions: row.note
        ? []
        : [
            { id: "yes", label: "Approve", default: true },
            { id: "no", label: "Not now" },
          ],
      createdAt: now - row.ago * 60_000,
      ...(row.aside ? { minimized: true as const } : {}),
    });
  }
  db.close();
}

const list = (page: Page) => page.locator("[data-card-list-resting]");
const titles = (page: Page) => list(page).locator('[role="option"] [data-list-row-title]');
const litTitle = (page: Page) =>
  list(page).locator('[role="option"][aria-selected="true"] [data-list-row-title]');
const viewSwitch = (page: Page, to: "list" | "stack") =>
  page.locator(`[data-card-view-switch] [data-card-view="${to}"] button`);
const litView = (page: Page) => page.locator("[data-card-view-switch] [data-lit]");
const sortMenu = (page: Page) => list(page).locator("[data-card-list-sort] button");
const fold = (page: Page) => list(page).locator("[data-card-list-aside]");
/** "N put aside" where the list's fold is not on screen. */
const putAsideMenu = (page: Page) => page.locator("[data-put-aside-menu] button");
const item = (page: Page, name: string) => page.getByRole("menu").getByText(name, { exact: true });

async function sortBy(page: Page, order: string): Promise<void> {
  await sortMenu(page).click();
  await item(page, order).click();
  await expect(sortMenu(page)).toHaveText(order);
}

/** How many cards the core itself holds put aside. */
const asideAtCore = (page: Page) =>
  page.evaluate(
    async () => (await window.infinitary.cards.list()).filter((card) => card.minimized).length,
  );

// biome-ignore lint/correctness/noEmptyPattern: Playwright fixture signature.
test("the open cards stand by date in the list, the stack and after a restart", async ({}) => {
  const userDataDir = scratchDir("infinitary-card-sort-");
  seed(userDataDir, OPEN);
  const first = await launchApp({ userDataDir, withMockProvider: true });
  try {
    const { app, page } = first;
    await expect(shownCard(page, PAYMENTS)).toBeVisible();

    await test.step("with nothing chosen the most urgent card stands first", async () => {
      await viewSwitch(page, "list").click();
      await expect(titles(page)).toHaveText(URGENT_FIRST);
      await expect(sortMenu(page)).toHaveText(m.uiCardListSortUrgent());
    });

    await test.step("each order moves the rows, and the lit card stays lit", async () => {
      await expect(list(page).getByRole("listbox")).toBeFocused();
      await page.keyboard.press("ArrowDown");
      await expect(litTitle(page)).toHaveText(RATE);
      for (const [order, rows] of [
        [m.uiCardListSortNewest(), NEWEST_FIRST],
        [m.uiCardListSortOldest(), OLDEST_FIRST],
        [m.uiCardListSortUrgent(), URGENT_FIRST],
        [m.uiCardListSortNewest(), NEWEST_FIRST],
      ] as const) {
        await sortBy(page, order);
        await expect(titles(page)).toHaveText(rows);
        await expect(litTitle(page)).toHaveText(RATE);
      }
    });

    await test.step("the stack opens on that card and pages in the same order", async () => {
      await pressWindowKey(app, "u", ["meta", "shift"]);
      await expect(litView(page)).toHaveAttribute("data-card-view", "stack");
      for (const [step, title] of [RATE, GUIDE, SPEED, PAYMENTS, DOCS].entries()) {
        if (step > 0)
          await page.getByRole("button", { name: m.uiCardStackNext(), exact: true }).click();
        await expect(shownCard(page, title)).toBeVisible();
        await expect(pagerAt(page, NEWEST_FIRST.indexOf(title) + 1, 5)).toBeVisible();
        await stageAtRest(page);
      }
    });

    await test.step("the key still puts every card aside and brings them back, in the order chosen", async () => {
      await pressWindowKey(app, "m", ["meta", "alt", "shift"]);
      await expect(putAsideMenu(page)).toHaveText(m.uiCardListAside({ count: 5 }));
      await expect.poll(() => asideAtCore(page)).toBe(5);
      await pressWindowKey(app, "m", ["meta", "alt", "shift"]);
      await expect(putAsideMenu(page)).toHaveCount(0);
      await expect.poll(() => asideAtCore(page)).toBe(0);
      await pressWindowKey(app, "u", ["meta", "shift"]);
      await expect(titles(page)).toHaveText(NEWEST_FIRST);
    });
  } finally {
    await first.close();
  }

  const second = await launchApp({ userDataDir, withMockProvider: true });
  try {
    await expect(titles(second.page)).toHaveText(NEWEST_FIRST);
    await expect(sortMenu(second.page)).toHaveText(m.uiCardListSortNewest());
    await sortBy(second.page, m.uiCardListSortUrgent());
  } finally {
    await second.close();
  }

  const third = await launchApp({ userDataDir, withMockProvider: true });
  try {
    await expect(titles(third.page)).toHaveText(URGENT_FIRST);
    await expect(sortMenu(third.page)).toHaveText(m.uiCardListSortUrgent());
  } finally {
    await third.close();
  }
});

// biome-ignore lint/correctness/noEmptyPattern: Playwright fixture signature.
test("cards put aside come back from the list, the stack and an empty stage", async ({}) => {
  const EVERY = [PAYMENTS, RATE, GUIDE, COLORS, SPEED, DOCS, IMAGES];
  const userDataDir = scratchDir("infinitary-cards-back-");
  seed(userDataDir, [...OPEN, ...AWAY]);
  const launched = await launchApp({ userDataDir, withMockProvider: true });
  try {
    const { app, page } = launched;
    await expect(shownCard(page, PAYMENTS)).toBeVisible();
    await viewSwitch(page, "list").click();
    await expect(titles(page)).toHaveText(URGENT_FIRST);

    await test.step("a row's Bring back returns that card to its place, and the list stays", async () => {
      const back = fold(page).getByRole("button", { name: m.uiCardBringBack(), exact: true });
      // By keys alone: Tab from the rows to the fold, past Bring all back and the first row.
      await expect(list(page).getByRole("listbox")).toBeFocused();
      await page.keyboard.press("Tab");
      await expect(
        fold(page).getByRole("button", { name: m.uiCardListAside({ count: 2 }) }),
      ).toBeFocused();
      await page.keyboard.press("Enter");
      await expect(back).toHaveCount(2);
      for (let stop = 0; stop < 5; stop++) await page.keyboard.press("Tab");
      await expect(back.nth(1)).toBeFocused();
      await page.keyboard.press("Enter");
      await expect(titles(page)).toHaveText([PAYMENTS, RATE, GUIDE, COLORS, SPEED, DOCS]);
      await expect(litTitle(page)).toHaveText(PAYMENTS);
      await expect(
        fold(page).getByRole("button", { name: m.uiCardListAside({ count: 1 }) }),
      ).toBeVisible();
      await expect.poll(() => asideAtCore(page)).toBe(1);

      // The next card's button took the keyboard.
      await expect(back).toBeFocused();
      await back.click();
      await expect(titles(page)).toHaveText(EVERY);
      await expect(fold(page)).toHaveCount(0);
    });

    await test.step("Bring all back on the fold returns every card while others are open", async () => {
      await pressWindowKey(app, "m", ["meta", "shift"]);
      await expect(titles(page)).toHaveCount(6);
      await pressWindowKey(app, "m", ["meta", "shift"]);
      await expect(titles(page)).toHaveCount(5);
      await expect(list(page).getByRole("listbox")).toBeFocused();
      await page.keyboard.press("Tab");
      await page.keyboard.press("Tab");
      await expect(fold(page).getByRole("button", { name: m.uiCardBringAllBack() })).toBeFocused();
      await page.keyboard.press("Enter");
      await expect(titles(page)).toHaveText(EVERY);
      await expect.poll(() => asideAtCore(page)).toBe(0);
    });

    await test.step("on an empty stage the menu brings back one card, and beside that card the rest", async () => {
      await list(page).locator("[data-card-list-put-all-aside]").click();
      await expect(list(page)).toHaveCount(0);
      await expect(putAsideMenu(page)).toHaveText(m.uiCardListAside({ count: 7 }));
      await putAsideMenu(page).click();
      await item(page, COLORS).click();
      await expect(shownCard(page, COLORS)).toBeVisible();
      await stageAtRest(page);
      await expect(putAsideMenu(page)).toHaveText(m.uiCardListAside({ count: 6 }));
      await putAsideMenu(page).click();
      await item(page, m.uiCardBringAllBack()).click();
      await expect(titles(page)).toHaveText(EVERY);
      await expect(putAsideMenu(page)).toHaveCount(0);
    });

    await test.step("on an empty stage the menu brings back every card", async () => {
      await list(page).locator("[data-card-list-put-all-aside]").click();
      await expect(putAsideMenu(page)).toHaveText(m.uiCardListAside({ count: 7 }));
      await putAsideMenu(page).click();
      await item(page, m.uiCardBringAllBack()).click();
      await expect(titles(page)).toHaveText(EVERY);
      await expect.poll(() => asideAtCore(page)).toBe(0);
    });
  } finally {
    await launched.close();
  }
});
