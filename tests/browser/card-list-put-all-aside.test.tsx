import type { Card } from "@shared/cards";
import { createRoot } from "react-dom/client";
import { expect, test, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { CardList } from "../../src/renderer/src/app/stage/CardList";
import { fakeBridge } from "./bridge";

// The ask (INF-9496): the resting card list's title bar has a put-aside button
// that minimizes every card.

const card = (id: string, title: string): Card => ({
  id,
  title,
  body: `<p>${title}</p>`,
  author: "crewmate",
  meta: "crewmate",
  taskId: `task-${id}`,
  priority: 20,
  status: "ready",
  actions: [{ id: "yes", label: "Approve", default: true }],
  createdAt: Date.UTC(2026, 11, 5, 12, 0),
});

test("the head minus calls onPutAllAside once per click without opening a row", async () => {
  Object.defineProperty(window, "infinitary", { configurable: true, value: fakeBridge({}).api });
  const onPutAllAside = vi.fn();
  const onOpen = vi.fn();
  const mount = document.createElement("div");
  document.body.append(mount);
  const root = createRoot(mount);
  try {
    root.render(
      <CardList
        entries={[
          card("c-1", "Approve the outline for the setup guide"),
          card("c-2", "Ship the rate limit fix today?"),
        ]}
        aside={[]}
        lit={0}
        unreadIds={[]}
        width={800}
        resting
        onLight={() => {}}
        onOpen={onOpen}
        onPutAside={() => {}}
        onPutAllAside={onPutAllAside}
        onDone={() => {}}
        onBringBack={() => {}}
        onReturn={() => {}}
        onBringAllBack={() => {}}
      />,
    );
    const press = async (selector: string) => {
      await expect.poll(() => mount.querySelector(selector)).not.toBeNull();
      await userEvent.click(page.elementLocator(mount.querySelector(selector) as HTMLElement));
    };
    await press("[data-card-list-put-all-aside]");
    expect(onPutAllAside).toHaveBeenCalledTimes(1);
    expect(onOpen).not.toHaveBeenCalled();

    // The same list hears a press on a row, so the silence above is the minus's own.
    await press('[data-list-index="1"]');
    expect(onOpen.mock.calls).toEqual([[1]]);
    expect(onPutAllAside).toHaveBeenCalledTimes(1);
  } finally {
    root.unmount();
    mount.remove();
  }
});
