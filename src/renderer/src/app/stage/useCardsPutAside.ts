import type { Card } from "@shared/cards";
import { useSyncExternalStore } from "react";
import { projectFocus } from "../projectFocus";
import { cardsPutAside } from "../stackActions";
import { useShellStore } from "../store";

/**
 * The cards Bring all back would bring back (`cardsPutAside`), as they change.
 * Another focus or board can change which ones the focus lets through while no
 * open card comes or goes, and then the shell's state stays the same object:
 * so this listens to the focus itself, and draws again only for other cards.
 */
export function useCardsPutAside(): Card[] {
  const cards = useShellStore((s) => s.cards);
  const letThroughCardIds = useShellStore((s) => s.letThroughCardIds);
  const letThroughFocus = useShellStore((s) => s.letThroughFocus);
  const aside = () => cardsPutAside({ cards, letThroughCardIds, letThroughFocus });
  const ids = () =>
    aside()
      .map((card) => card.id)
      .join();
  useSyncExternalStore(projectFocus.subscribe, ids, ids);
  return aside();
}
