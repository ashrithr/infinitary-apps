import type { Card } from "@shared/cards";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { stackOf } from "./stack";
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
