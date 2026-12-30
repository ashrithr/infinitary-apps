import type { Card } from "@shared/cards";
import type { InvokeResponse } from "@shared/ipc";
import { expect, test } from "vitest";
import { page, userEvent } from "vitest/browser";
import { fakeBridge } from "./bridge";
import { seededHome, subscribed } from "./freshHome";
import { SHOWN_ENTRY, stageAtRest } from "./stack";
import { openSize, openWindow } from "./window";

/**
 * The buttons that bring cards put aside back (the ask for a visible way back
 * beside the keyboard shortcut), from the keyboard: one card at a time and all
 * at once on the list's fold, and from the "N put aside" menu in the stack view
 * and on an empty stage. They follow the project focus as it moves
 * (docs/project-focus.md, "Put every card aside or bring them back follows the
 * focus"): going from one project to another changes no card, yet the fold and
 * the menu then name the other project's cards, the ones Bring all back returns.
 */

const WAITING = ["Pick the release window", "Compare the two launch plans"];
const APP = { repoId: "repo-app", name: "harbor-app", key: "APP" };
const WEB = { repoId: "repo-web", name: "harbor-site", key: "WEB" };
const ASIDE = [
  "The tide chart loads twice as fast",
  "The pricing page is ready",
  "The new footer is ready",
] as const;
const ABOUT = [
  { task: "Speed up the tide chart", title: ASIDE[0], repoId: APP.repoId },
  { task: "Refresh the pricing page", title: ASIDE[1], repoId: WEB.repoId },
  { task: "Rebuild the footer", title: ASIDE[2], repoId: WEB.repoId },
];

const part = (selector: string) => document.querySelector<HTMLElement>(selector);
const list = () => document.querySelector<HTMLElement>("[data-card-list-resting]");
const titles = () =>
  [...(list()?.querySelectorAll('[role="option"] [data-list-row-title]') ?? [])].map(
    (title) => title.textContent,
  );
const litTitle = () =>
  list()?.querySelector('[role="option"][aria-selected="true"] [data-list-row-title]')?.textContent;
const menu = () => document.querySelector<HTMLButtonElement>("[data-put-aside-menu] button");
const shownTitle = () => document.querySelector(`${SHOWN_ENTRY} [data-card-title]`)?.textContent;

/** What holds the keyboard, by its words and, for a row's button, the card it names. */
function focused(): string {
  const at = document.activeElement;
  const about = document.getElementById(at?.getAttribute("aria-describedby") ?? "")?.textContent;
  const words = at?.getAttribute("aria-label") ?? at?.textContent ?? "";
  return about ? `${words}: ${about}` : words;
}

const foldCount = () => part("[data-card-list-aside] button[aria-expanded]")?.textContent;

async function focusOn({ key, name }: typeof APP): Promise<void> {
  for (const selector of ["[data-project-focus-pill]", `[data-project-focus-option="${key}"]`]) {
    await expect.poll(() => part(selector)).not.toBeNull();
    await userEvent.click(page.elementLocator(part(selector) as HTMLElement));
  }
  await expect.poll(() => part("[data-pf-focused]")?.textContent).toContain(name);
}

test("cards put aside come back one at a time and all at once from buttons the keyboard reaches", async () => {
  const seeded = subscribed(
    await seededHome({ projects: [APP, WEB], waiting: WAITING, aside: ABOUT }),
  );
  const prefs = seeded["inf:shell:preferences"] as InvokeResponse<"inf:shell:preferences">;
  const home = {
    ...seeded,
    "inf:shell:preferences": {
      ...prefs,
      appearance: { ...prefs.appearance, cardView: "list" as const },
    },
  };
  const bridge = fakeBridge(home);
  let cards = home["inf:cards:list"] as Card[];
  bridge.answer("inf:cards:list", () => cards);
  bridge.answer("inf:cards:seen-update", { ok: true });
  bridge.answer("inf:settings:layout:set", (layout) => layout);
  bridge.answer("inf:cards:minimize", (id, minimized) => {
    cards = cards.map((card) => {
      if (card.id !== id) return card;
      const { minimized: _was, ...rest } = card;
      return (minimized ? { ...rest, minimized: true } : rest) as Card;
    });
    setTimeout(() => bridge.push("inf:cards", cards));
    return { ok: true };
  });
  await openSize();
  await openWindow(bridge);
  await expect.poll(titles).toEqual(WAITING);

  // Section: Tab from the rows reaches the fold, then Bring all back, then each card's own button.
  list()?.querySelector<HTMLElement>('[role="listbox"]')?.focus();
  await userEvent.keyboard("{Tab}");
  expect(focused()).toBe("3 put aside");
  await userEvent.keyboard("{Enter}{Tab}");
  expect(focused()).toBe("Bring all back");
  await userEvent.keyboard("{Tab}{Tab}");
  await expect.poll(focused).toBe(`Bring back: ${ASIDE[2]}`);

  // Section: it brings that card back among the rows, the list and its lit row staying, and the next button takes the keyboard.
  await userEvent.keyboard("{Enter}");
  await expect.poll(titles).toEqual([...WAITING, ASIDE[2]]);
  expect(litTitle()).toBe(WAITING[0]);
  expect(focused()).toBe(`Bring back: ${ASIDE[1]}`);

  // Section: Bring all back empties the fold, and the rows take the keyboard.
  await userEvent.keyboard("{Shift>}{Tab}{Tab}{/Shift}");
  expect(focused()).toBe("Bring all back");
  await userEvent.keyboard("{Enter}");
  await expect.poll(titles).toEqual([...WAITING, ...ASIDE]);
  expect(document.activeElement?.getAttribute("role")).toBe("listbox");
  expect(list()?.querySelector("[data-card-list-aside]")).toBeNull();

  // Section: with a card open, "1 put aside" beside the view switch holds the one put aside, and a pick shows it.
  cards = cards.map((card) => (card.title === ASIDE[1] ? { ...card, minimized: true } : card));
  bridge.push("inf:cards", cards);
  await expect.poll(titles).toEqual([...WAITING, ASIDE[0], ASIDE[2]]);
  await userEvent.keyboard("{Enter}");
  await expect.poll(shownTitle).toBe(WAITING[0]);
  await stageAtRest();
  await expect.poll(() => menu()?.textContent).toBe("1 put aside");
  menu()?.focus();
  await userEvent.keyboard("{Enter}");
  await expect.poll(focused).toBe("Bring all back");
  await userEvent.keyboard("{ArrowDown}");
  await expect.poll(focused).toContain(ASIDE[1]);
  await userEvent.keyboard("{Enter}");
  await expect.poll(shownTitle).toBe(ASIDE[1]);
  await stageAtRest();
  expect(menu()).toBeNull();

  // Section: on an empty stage the same menu brings back every card.
  cards = cards.map((card) => ({ ...card, minimized: true }));
  bridge.push("inf:cards", cards);
  await expect.poll(() => menu()?.textContent).toBe("5 put aside");
  menu()?.focus();
  await userEvent.keyboard("{Enter}");
  await expect.poll(focused).toContain("Bring all back");
  await userEvent.keyboard("{Enter}");
  await expect.poll(titles).toEqual([...WAITING, ...ASIDE]);
  expect(menu()).toBeNull();
  await expect.poll(() => document.activeElement?.getAttribute("role")).toBe("listbox");

  // Section: another project in focus changes no card, yet the fold then counts that project's own.
  cards = cards.map((card) => (card.taskId ? { ...card, minimized: true } : card));
  bridge.push("inf:cards", cards);
  await expect.poll(foldCount).toBe("3 put aside");
  await focusOn(APP);
  await expect.poll(foldCount).toBe("1 put aside");
  await focusOn(WEB);
  await expect.poll(foldCount).toBe("2 put aside");

  // Section: on an empty stage the menu goes from one project's cards to the other's too.
  cards = cards.filter((card) => card.minimized);
  bridge.push("inf:cards", cards);
  await expect.poll(() => menu()?.textContent).toBe("2 put aside");
  await focusOn(APP);
  await expect.poll(() => menu()?.textContent).toBe("1 put aside");

  // Section: Bring all back returns the card the menu names, and leaves the other project's aside.
  menu()?.focus();
  await userEvent.keyboard("{Enter}");
  const items = () => [...document.querySelectorAll('[role="menu"] [role="menuitem"]')];
  await expect.poll(() => items().length).toBe(2);
  expect(items()[1]?.textContent).toContain(ASIDE[0]);
  await userEvent.keyboard("{Enter}");
  await expect
    .poll(() => cards.filter((card) => !card.minimized).map((card) => card.title))
    .toEqual([ASIDE[0]]);
  await expect.poll(menu).toBeNull();

  expect([...new Set(bridge.unanswered)]).toEqual([]);
});
