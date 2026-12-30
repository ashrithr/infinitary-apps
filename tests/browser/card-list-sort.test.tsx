import type { Card } from "@shared/cards";
import type { InvokeResponse } from "@shared/ipc";
import type { Appearance } from "@shared/preferences";
import { expect, test } from "vitest";
import { userEvent } from "vitest/browser";
import { fakeBridge } from "./bridge";
import { seededHome, subscribed } from "./freshHome";
import { answerStack } from "./stack";
import { openSize, openWindow } from "./window";

/**
 * The sort menu in the card list's title bar, from the keyboard (the ask to
 * sort the open cards by date): the list opens with the most urgent first, a
 * pick stands the rows by date with the same row lit, the choice is saved, a
 * card that arrives later takes its place by date, and a choice that cannot be
 * saved says so (primitives/predicted-changes.md).
 */

const URGENT = "Which payment methods should the first release take?";
const SOON = "Ship the rate limit fix today?";
const CALM = "Approve the outline for the setup guide";
const LATE = "Publish the search speed measurements?";

const CARDS = [
  { title: CALM, priority: 20, hour: 6 },
  { title: URGENT, priority: 40, hour: 9 },
  { title: SOON, priority: 30, hour: 8 },
  { title: LATE, priority: 10, hour: 10 },
];

const list = () => document.querySelector<HTMLElement>("[data-card-list-resting]");
const listbox = () => list()?.querySelector<HTMLElement>('[role="listbox"]');
const titles = () =>
  [...(list()?.querySelectorAll('[role="option"] [data-list-row-title]') ?? [])].map(
    (title) => title.textContent,
  );
const litTitle = () =>
  list()?.querySelector('[role="option"][aria-selected="true"] [data-list-row-title]')?.textContent;
const trigger = () => list()?.querySelector<HTMLButtonElement>("[data-card-list-sort] button");
const refusal = () => list()?.querySelector('[role="alert"]')?.textContent;
const focusedChoice = () =>
  document.activeElement?.getAttribute("role") === "menuitemradio"
    ? {
        words: document.activeElement.textContent,
        checked: document.activeElement.getAttribute("aria-checked"),
      }
    : null;

test("the card list's sort menu stands the cards by date from the keyboard", async () => {
  const seeded = subscribed(await seededHome({ cards: CARDS }));
  const prefs = seeded["inf:shell:preferences"] as InvokeResponse<"inf:shell:preferences">;
  let saved: Appearance = { ...prefs.appearance, cardView: "list" };
  const home = { ...seeded, "inf:shell:preferences": { ...prefs, appearance: saved } };
  const bridge = fakeBridge(home);
  answerStack(bridge, home);
  bridge.answer("inf:settings:appearance:get", () => saved);
  bridge.answer("inf:settings:appearance:set", (appearance) => {
    saved = appearance;
    return saved;
  });
  await openSize();
  await openWindow(bridge);

  // Section: with nothing chosen the most urgent card is first, as it always was.
  await expect.poll(titles).toEqual([URGENT, SOON, CALM, LATE]);
  await expect.poll(() => trigger()?.textContent).toBe("Most urgent first");

  // Section: Shift Tab from the rows passes the minus and reaches the menu, on the current choice.
  listbox()?.focus();
  await expect.poll(litTitle).toBe(URGENT);
  await userEvent.keyboard("{Shift>}{Tab}{Tab}{/Shift}");
  await expect.poll(() => document.activeElement === trigger()).toBe(true);
  await userEvent.keyboard("{Enter}");
  await expect.poll(focusedChoice).toEqual({ words: "Most urgent first", checked: "true" });

  // Section: Newest first stands the rows by date, the row that was lit still lit.
  await userEvent.keyboard("{ArrowDown}{Enter}");
  await expect.poll(titles).toEqual([LATE, URGENT, SOON, CALM]);
  expect(litTitle()).toBe(URGENT);
  await expect.poll(() => document.activeElement === trigger()).toBe(true);
  expect(trigger()?.textContent).toBe("Newest first");
  await expect.poll(() => saved.cardOrder).toBe("newest");

  // Section: a card that arrives takes its place by date, though its urgency would put it last.
  const cards = home["inf:cards:list"] as Card[];
  const late = cards.find((card) => card.title === LATE);
  if (!late) throw new Error("The home seeds no late card");
  const arrived = "The docs site is updated";
  bridge.push("inf:cards", [
    ...cards,
    { ...late, id: "sorted-5", title: arrived, priority: 5, createdAt: late.createdAt - 1 },
  ]);
  await expect.poll(titles).toEqual([LATE, arrived, URGENT, SOON, CALM]);
  expect(litTitle()).toBe(URGENT);

  // Section: Oldest first turns the rows about.
  await expect.poll(() => document.querySelector('[role="menu"]')).toBeNull();
  await userEvent.keyboard("{Enter}");
  await expect.poll(focusedChoice).toEqual({ words: "Newest first", checked: "true" });
  await userEvent.keyboard("{ArrowDown}{Enter}");
  await expect.poll(titles).toEqual([CALM, SOON, URGENT, arrived, LATE]);
  expect(litTitle()).toBe(URGENT);
  await expect.poll(() => saved.cardOrder).toBe("oldest");

  // Section: a choice the home cannot save puts the old order back and says why under the menu.
  const full = "There is no room left on this disk.";
  let room = false;
  bridge.answer("inf:settings:appearance:set", (appearance) => {
    if (!room) throw new Error(full);
    saved = appearance;
    return saved;
  });
  const chooseNewest = async () => {
    await expect.poll(() => document.querySelector('[role="menu"]')).toBeNull();
    await userEvent.keyboard("{Enter}");
    await expect.poll(focusedChoice).toEqual({ words: "Oldest first", checked: "true" });
    await userEvent.keyboard("{ArrowUp}{Enter}");
  };
  expect(refusal()).toBeUndefined();
  await chooseNewest();
  await expect.poll(refusal).toBe(`Could not save this setting: ${full}`);
  expect(titles()).toEqual([CALM, SOON, URGENT, arrived, LATE]);
  expect(trigger()?.textContent).toBe("Oldest first");

  // Section: chosen again once it can be saved, the order holds and the words go.
  room = true;
  await chooseNewest();
  await expect.poll(titles).toEqual([LATE, arrived, URGENT, SOON, CALM]);
  await expect.poll(refusal).toBeUndefined();
  expect(saved.cardOrder).toBe("newest");

  expect([...new Set(bridge.unanswered)]).toEqual([]);
});
