import * as m from "@shared/i18n/messages.generated";
import { RowMenu } from "../../design/core/RowMenu";
import { offWords } from "../../devices/viewWords";
import type { CommandKeys } from "../keyHints";
import { cardsInOrder } from "../stack";
import { cardsPutAside } from "../stackActions";
import { useShellStore } from "../store";
import { CardRowKey } from "./CardList";

/**
 * The cards put aside, wherever the card list and its fold are not on screen
 * (design skill CardStack, "Cards put aside"): "N put aside" beside the
 * stack's view switch, and in the pager's place on an empty stage. It brings
 * back every card, or the one picked, which then shows.
 */
export function PutAsideMenu({ keys }: { keys?: CommandKeys }) {
  const cards = useShellStore((s) => s.cards);
  const letThroughCardIds = useShellStore((s) => s.letThroughCardIds);
  const letThroughFocus = useShellStore((s) => s.letThroughFocus);
  const off = useShellStore((s) => offWords(s.thisMac));
  const bringBackEveryCard = useShellStore((s) => s.bringBackEveryCard);
  const focusCard = useShellStore((s) => s.focusCard);
  const aside = cardsInOrder(
    cardsPutAside({ cards, letThroughCardIds, letThroughFocus }),
    "newest",
  );
  if (aside.length === 0) return null;
  const words = m.uiCardListAside({ count: aside.length });
  return (
    <span data-put-aside-menu="" style={{ display: "inline-flex", whiteSpace: "nowrap" }}>
      <RowMenu
        label={words}
        word={words}
        items={[
          {
            id: "all",
            label: m.uiCardBringAllBack(),
            onSelect: bringBackEveryCard,
            ...(keys?.keys ? { keys: keys.keys } : {}),
            ...(keys?.["aria-keyshortcuts"] ? { keyShortcuts: keys["aria-keyshortcuts"] } : {}),
            ...(off ? { disabled: true, detail: off } : {}),
          },
          { separator: true },
          ...aside.map((card) => ({
            id: card.id,
            label: card.title,
            trailing: <CardRowKey card={card} />,
            onSelect: () => void focusCard(card.id),
            ...(off ? { disabled: true } : {}),
          })),
        ]}
      />
    </span>
  );
}
