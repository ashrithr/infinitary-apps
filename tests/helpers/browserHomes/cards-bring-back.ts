import { CardStore } from "../../../src/core/storage/cardStore";
import { openDatabase } from "../../../src/core/storage/db";
import type { HomeRead } from "../browserFreshHome";

type Input = { waiting: string[]; aside: string[] };

const WAITING = 2;
const ASIDE = 3;

const idOf = (index: number) => `back-${index + 1}`;

/** Each card's thread, read when the stage shows or prepares it. */
export const asked: HomeRead[] = Array.from({ length: WAITING + ASIDE }, (_, i) => [
  "inf:cards:thread",
  [idOf(i)],
]);

/** Notes of one urgency, each a minute after the one before: the waiting ones first, then those put aside. */
export default function seed(userDataDir: string, { waiting, aside }: Input): void {
  if (waiting.length !== WAITING || aside.length !== ASIDE)
    throw new Error(`The seed holds ${WAITING} waiting notes and ${ASIDE} put aside`);
  const db = openDatabase(userDataDir);
  try {
    const store = new CardStore(db);
    for (const [index, title] of [...waiting, ...aside].entries())
      store.upsert({
        id: idOf(index),
        author: "firstmate",
        meta: "firstmate",
        priority: 25,
        title,
        body: `<p>${title}.</p>`,
        actions: [],
        status: "ready",
        createdAt: Date.UTC(2026, 11, 28, 9, index),
        ...(index >= WAITING ? { minimized: true } : {}),
      });
  } finally {
    db.close();
  }
}
