import { CardStore } from "../../../src/core/storage/cardStore";
import { openDatabase } from "../../../src/core/storage/db";
import type { HomeRead } from "../browserFreshHome";

type Input = { cards: { title: string; priority: number; hour: number }[] };

/** A morning's cards: each arrives on its own hour. */
const HOUR = 60 * 60_000;
const DAY = Date.UTC(2026, 11, 28);
const COUNT = 4;

const idOf = (index: number) => `sorted-${index + 1}`;

/** Each card's thread, read when the stage under the list shows or prepares it. */
export const asked: HomeRead[] = Array.from({ length: COUNT }, (_, i) => [
  "inf:cards:thread",
  [idOf(i)],
]);

/** Ready notes from the first mate whose urgency and arrival disagree. */
export default function seed(userDataDir: string, { cards }: Input): void {
  if (cards.length !== COUNT) throw new Error(`The seed stacks exactly ${COUNT} notes`);
  const db = openDatabase(userDataDir);
  try {
    const store = new CardStore(db);
    for (const [index, { title, priority, hour }] of cards.entries())
      store.upsert({
        id: idOf(index),
        author: "firstmate",
        meta: "firstmate",
        priority,
        title,
        body: `<p>${title}.</p>`,
        actions: [],
        status: "ready",
        createdAt: DAY + hour * HOUR,
      });
  } finally {
    db.close();
  }
}
