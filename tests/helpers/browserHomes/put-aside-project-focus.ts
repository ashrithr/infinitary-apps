import { join } from "node:path";
import { CardStore } from "../../../src/core/storage/cardStore";
import { openDatabase } from "../../../src/core/storage/db";
import { seedTask } from "../../../src/core/tasks/seedTask";
import { TaskService } from "../../../src/core/tasks/taskService";
import { seedProject } from "../../e2e/projectSeed";
import type { HomeRead } from "../browserFreshHome";

type Project = { repoId: string; name: string; key: string };
type Aside = { task: string; title: string; repoId: string };
type Input = { projects: Project[]; waiting: string[]; aside: Aside[] };

const WAITING = 2;
const ASIDE = 3;
const waitingId = (index: number) => `waiting-${index + 1}`;
const asideId = (index: number) => `aside-${index + 1}`;

/** Each card's thread, read when the stage shows or prepares it. */
export const asked: HomeRead[] = [
  ...Array.from({ length: WAITING }, (_, i) => waitingId(i)),
  ...Array.from({ length: ASIDE }, (_, i) => asideId(i)),
].map((id) => ["inf:cards:thread", [id]]);

/**
 * Two projects, notes about neither waiting on the stage, and a crewmate's note
 * put aside for each task of theirs, each a minute after the one before.
 */
export default function seed(userDataDir: string, { projects, waiting, aside }: Input): void {
  if (waiting.length !== WAITING || aside.length !== ASIDE)
    throw new Error(`The seed holds ${WAITING} waiting notes and ${ASIDE} put aside`);
  const db = openDatabase(userDataDir);
  try {
    for (const { repoId, name, key } of projects)
      seedProject(db, {
        id: repoId,
        path: join(userDataDir, name),
        name,
        setupKind: "clone",
        origin: null,
        runsOn: null,
        delivery: "direct-pr",
        addedAt: Date.now(),
        key,
      });
    const tasks = new TaskService({ db, strict: true });
    const cards = new CardStore(db);
    const note = { priority: 15, actions: [], status: "ready" as const };
    const at = (index: number) => Date.UTC(2026, 11, 28, 9, index);
    for (const [index, title] of waiting.entries())
      cards.upsert({
        ...note,
        id: waitingId(index),
        author: "firstmate",
        meta: "firstmate",
        title,
        body: `<p>${title}.</p>`,
        createdAt: at(index),
      });
    for (const [index, { task, title, repoId }] of aside.entries()) {
      const about = seedTask(tasks, {
        id: `task-${index + 1}`,
        title: task,
        repoId,
        status: "idle",
      });
      cards.upsert({
        ...note,
        id: asideId(index),
        author: "crewmate",
        meta: "crewmate",
        taskId: about.id,
        title,
        body: `<p>${title}.</p>`,
        createdAt: at(WAITING + index),
        minimized: true,
      });
    }
  } finally {
    db.close();
  }
}
