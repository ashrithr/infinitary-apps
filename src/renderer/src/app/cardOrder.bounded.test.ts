import type { Card } from "@shared/cards";
import { type CardOrder, cardOrderSchema, DEFAULT_APPEARANCE } from "@shared/preferences";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { listLines, type OpenRecord, shownEntry, stackOf } from "./stack";
import { useShellStore } from "./store";
import { card, DECIDE, resetShell } from "./storeTestKit";

// Intent: the ask "sort the open cards by date", the most urgent first staying the usual order,
// with the stack, its pager and the list in one order (docs/renderer.md, "The cards' order"):
//
// 1. In every order each open card stands once in the stack, and the list draws the same rows.
// 2. A date order stands by when each card arrived, cards of one moment as the home orders them;
//    the usual order is the home's own.
// 3. What the window holds in front stays in front, in every order.
// 4. Neither another order nor a card that arrives changes the entry being read, or the home's list.
//
// Bounded check: on the window's real store, every list of up to four cards, each put aside or
// open and arrived at one of three moments, in every home order those make; its last card arriving
// after the rest; with and without a record held in front; from every order to every order; with
// each entry of the stack in turn the one being read.
// Not reached: five cards or more, a project focus, presses under way
// (pressLedger.bounded.test.ts holds those over one order), and the drawing itself.

const MOMENTS = [0, 1, 2] as const;
const MOST_CARDS = 4;
const ORDERS = cardOrderSchema.options;
const RECORD: OpenRecord = { taskId: "task-1" };

type Kind = { at: number; aside: boolean };
const KINDS: Kind[] = MOMENTS.flatMap((at) => [
  { at, aside: false },
  { at, aside: true },
]);

/** Every list of `length` kinds, which is every home order of them. */
function* kindLists(length: number): Generator<Kind[]> {
  if (length === 0) {
    yield [];
    return;
  }
  for (const rest of kindLists(length - 1)) for (const kind of KINDS) yield [...rest, kind];
}

const cardOf = ({ at, aside }: Kind, index: number): Card =>
  card({
    id: `card-${index}`,
    status: "ready",
    actions: DECIDE,
    createdAt: at,
    ...(aside ? { minimized: true } : {}),
  });

const state = () => useShellStore.getState();
const ids = (entries: readonly { id: string }[]) => entries.map((entry) => entry.id);
const sortCards = (cardOrder: CardOrder) =>
  state().applyAppearance({ ...DEFAULT_APPEARANCE, cardOrder });

/** Rules 1 to 3 of what the window shows now, told from the home's list alone. */
function broken(home: readonly Card[], records: readonly OpenRecord[], order: CardOrder) {
  const shown = stackOf(state());
  const held = shown.slice(0, records.length);
  const open = shown.slice(records.length);
  const place = (id: string) => home.findIndex((item) => item.id === id);
  const waiting = ids(home.filter((item) => !item.minimized));
  if (held.some((entry) => place(entry.id) >= 0)) return "a held view left the front";
  if (ids(open).toSorted().join() !== waiting.toSorted().join()) return "not each open card once";
  const lines = listLines(state(), []);
  if (ids(lines.entries).join() !== ids(shown).join()) return "the list is not the stack";
  if (order === "urgency") return ids(open).join() === waiting.join() ? null : "not the home's";
  for (let index = 1; index < open.length; index++) {
    const [a, b] = [open[index - 1] as Card, open[index] as Card];
    const wait = order === "newest" ? a.createdAt - b.createdAt : b.createdAt - a.createdAt;
    if (wait < 0) return "not by date";
    if (wait === 0 && place(a.id) > place(b.id)) return "one moment, not in the home's order";
  }
  return null;
}

beforeEach(() => {
  resetShell();
  // The look paints the page as it lands, and a list that lands asks whether someone is typing.
  vi.stubGlobal("HTMLElement", class {});
  vi.stubGlobal("document", {
    documentElement: {
      style: { setProperty: () => {} },
      hasAttribute: () => false,
      getAttribute: () => "opaque",
    },
  });
});
afterEach(() => {
  vi.unstubAllGlobals();
  resetShell();
});

it("keeps every small stack whole, in the order chosen, with the entry being read in front", () => {
  let cases = 0;
  for (let length = 0; length <= MOST_CARDS; length++)
    for (const kinds of kindLists(length))
      for (const records of [[], [RECORD]])
        for (const from of ORDERS) {
          // What the home sent, in its own order: the window is handed other lists, so a sort
          // that moves the list it was given shows against this one.
          const home: readonly Card[] = kinds.map(cardOf);
          const sent = () => kinds.map(cardOf);
          resetShell();
          sortCards(from);
          useShellStore.setState({ records });
          state().applyCards(sent().slice(0, -1));
          const start = state();
          const before = stackOf(start);
          for (let reading = 0; reading < Math.max(1, before.length); reading++) {
            const read = before[reading]?.id;
            for (const to of ORDERS) {
              useShellStore.setState(
                { ...start, cards: [...start.cards], cardIndex: reading },
                true,
              );
              state().applyCards(sent());
              const said = JSON.stringify({ kinds, records, from, to, reading });
              expect(broken(home, records, from), said).toBeNull();
              if (read) expect(shownEntry(state())?.id, said).toBe(read);
              const front = shownEntry(state())?.id;
              sortCards(to);
              expect(broken(home, records, to), said).toBeNull();
              expect(shownEntry(state())?.id, said).toBe(front);
              expect(state().homeCards ?? state().cards, said).toEqual(home);
              cases++;
            }
          }
        }
  expect(cases).toBeGreaterThan(1_555);
});
