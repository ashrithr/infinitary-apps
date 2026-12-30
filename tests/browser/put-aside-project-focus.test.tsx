import type { Card } from "@shared/cards";
import * as m from "@shared/i18n/messages.generated";
import type { InvokeResponse } from "@shared/ipc";
import { expect, test } from "vitest";
import { page, userEvent } from "vitest/browser";
import { fakeBridge } from "./bridge";
import { seededHome, subscribed } from "./freshHome";
import { openSize, openWindow } from "./window";

/**
 * The cards put aside follow the project focus as it moves (docs/project-focus.md,
 * "Put every card aside or bring them back follows the focus"): going from one
 * project to another changes no card, yet the list's fold and the menu on an empty
 * stage then name the other project's cards, the ones Bring all back returns.
 */

const APP = { repoId: "repo-app", name: "harbor-app", key: "APP" };
const WEB = { repoId: "repo-web", name: "harbor-site", key: "WEB" };
const WAITING = ["Pick the release window", "Compare the two launch plans"];
const TIDES = "The tide chart loads twice as fast";
const PRICES = "The pricing page is ready";
const FOOTER = "The new footer is ready";
const ASIDE = [
  { task: "Speed up the tide chart", title: TIDES, repoId: APP.repoId },
  { task: "Refresh the pricing page", title: PRICES, repoId: WEB.repoId },
  { task: "Rebuild the footer", title: FOOTER, repoId: WEB.repoId },
];

const part = (selector: string) => document.querySelector<HTMLElement>(selector);
const fold = () => part("[data-card-list-resting] [data-card-list-aside]");
const foldLine = () => fold()?.querySelector<HTMLElement>("button[aria-expanded]");
const menu = () => part("[data-put-aside-menu] button");
const menuItems = () =>
  [...document.querySelectorAll('[role="menu"] [role="menuitem"]')].map((item) => item.textContent);

async function focusOn({ key, name }: typeof APP): Promise<void> {
  const press = async (selector: string) => {
    await expect.poll(() => part(selector)).not.toBeNull();
    await userEvent.click(page.elementLocator(part(selector) as HTMLElement));
  };
  await press("[data-project-focus-pill]");
  await press(`[data-project-focus-option="${key}"]`);
  await expect.poll(() => part("[data-pf-focused]")?.textContent).toContain(name);
}

test("the cards put aside are the focused project's as the focus goes from one to another", async () => {
  const seeded = subscribed(
    await seededHome({ projects: [APP, WEB], waiting: WAITING, aside: ASIDE }),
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

  // Section: on the list the fold holds every card, then each project's own.
  await expect.poll(() => foldLine()?.textContent).toBe(m.uiCardListAside({ count: 3 }));
  await focusOn(APP);
  await expect.poll(() => foldLine()?.textContent).toBe(m.uiCardListAside({ count: 1 }));
  await focusOn(WEB);
  await expect.poll(() => foldLine()?.textContent).toBe(m.uiCardListAside({ count: 2 }));

  // Section: on an empty stage the menu goes from one project's cards to the other's too.
  cards = cards.filter((card) => card.minimized);
  bridge.push("inf:cards", cards);
  await expect.poll(() => menu()?.textContent).toBe(m.uiCardListAside({ count: 2 }));
  await focusOn(APP);
  await expect.poll(() => menu()?.textContent).toBe(m.uiCardListAside({ count: 1 }));

  // Section: Bring all back returns the card the menu names, and leaves the other project's aside.
  menu()?.focus();
  await userEvent.keyboard("{Enter}");
  await expect.poll(() => menuItems().length).toBe(2);
  expect(menuItems()[1]).toContain(TIDES);
  await userEvent.keyboard("{Enter}");
  await expect
    .poll(() => cards.filter((card) => !card.minimized).map((card) => card.title))
    .toEqual([TIDES]);
  await expect.poll(menu).toBeNull();

  expect([...new Set(bridge.unanswered)]).toEqual([]);
});
