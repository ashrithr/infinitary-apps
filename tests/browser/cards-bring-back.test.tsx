import type { Card } from "@shared/cards";
import type { InvokeResponse } from "@shared/ipc";
import { expect, test } from "vitest";
import { userEvent } from "vitest/browser";
import { fakeBridge } from "./bridge";
import { seededHome, subscribed } from "./freshHome";
import { SHOWN_ENTRY, stageAtRest } from "./stack";
import { openSize, openWindow } from "./window";

/**
 * The buttons that bring cards put aside back (the ask for a visible way back
 * beside the keyboard shortcut), from the keyboard: one card at a time and all
 * at once on the list's fold, and from the "N put aside" menu in the stack view
 * and on an empty stage.
 */

const WAITING = ["Pick the release window", "Compare the two launch plans"];
const ASIDE = [
  "Choose a name for the new panel",
  "Merge the login timeout fix?",
  "The weekly report is ready",
] as const;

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

test("cards put aside come back one at a time and all at once from buttons the keyboard reaches", async () => {
  const seeded = subscribed(await seededHome({ waiting: WAITING, aside: ASIDE }));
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

  expect([...new Set(bridge.unanswered)]).toEqual([]);
});
