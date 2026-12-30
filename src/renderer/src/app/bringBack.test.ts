import type { Card } from "@shared/cards";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { shownEntry, stackOf } from "./stack";
import { useShellStore } from "./store";
import { card, DECIDE, resetShell, throughDoor } from "./storeTestKit";

const state = () => useShellStore.getState();
const stackIds = () => stackOf(state()).map((entry) => entry.id);
const ready = (id: string, overrides: Partial<Card> = {}) =>
  card({ id, status: "ready", actions: DECIDE, ...overrides });

const reset = () => {
  vi.unstubAllGlobals();
  resetShell();
};
beforeEach(reset);
afterEach(reset);

// The ask for a visible button that brings one card put aside back: it returns to its place in the
// list, which stays in front with the same row lit.
it("brings one card back among the resting list's rows, leaving the rest aside and the lit row lit", () => {
  const cards = [
    ready("first", { minimized: true }),
    ready("lit"),
    ready("other"),
    ready("stays", { minimized: true }),
  ];
  const minimize = vi.fn(async (_id: string, _aside: boolean) => ({ ok: true as const }));
  vi.stubGlobal("window", {
    infinitary: throughDoor({ cards: { minimize, list: async () => cards } }),
  });
  state().applyCards(cards);
  useShellStore.setState({ cardView: "list", listOpen: false, cardIndex: 0 });

  state().returnCard("first");
  expect(stackIds()).toEqual(["first", "lit", "other"]);
  expect(stackIds()[state().cardIndex]).toBe("lit");
  expect(state().listOpen).toBe(false);
  expect(minimize.mock.calls).toEqual([["first", false]]);
});

// The same ask, for a card whose author asked that it hold its place (docs/card-authoring.md,
// "Declared continuity"): that claim is for its arrival, so back by the person's own press it never
// takes the stage from the card being read.
describe("a card put aside that would hold its place", () => {
  const cards = [ready("reading"), ready("held", { minimized: true, holdsPlace: true })];
  const open = (viewBand: 1 | 2) => {
    vi.stubGlobal("window", {
      infinitary: throughDoor({
        cards: { minimize: async () => ({ ok: true as const }), list: async () => cards },
      }),
    });
    state().applyCards(cards);
    useShellStore.setState({ cardView: "list", listOpen: true, viewBand });
  };

  it.each([
    ["Bring back, in one view", 1, () => state().returnCard("held")],
    ["Bring back, beside the card", 2, () => state().returnCard("held")],
    ["Bring all back, beside the card", 2, () => state().bringBackEveryCard()],
  ] as const)("leaves the card being read in front after %s", (_name, viewBand, press) => {
    open(viewBand);
    press();
    expect(stackIds()).toEqual(["reading", "held"]);
    expect(shownEntry(state())?.id).toBe("reading");
    // The home's own list, once it has the press, moves nothing either.
    state().applyCards([ready("reading"), ready("held", { holdsPlace: true })]);
    expect(shownEntry(state())?.id).toBe("reading");
  });

  it("comes to the front when its row is pressed, or when no card is in front", () => {
    open(2);
    state().focusCard("held");
    expect(shownEntry(state())?.id).toBe("held");

    reset();
    open(1);
    state().applyCards([ready("other", { minimized: true }), ...cards.slice(1)]);
    state().bringBackEveryCard();
    expect(stackIds()).toEqual(["other", "held"]);
    expect(shownEntry(state())?.id).toBe("held");
  });
});
