import * as m from "@shared/i18n/messages.generated";
import { type CardOrder, cardOrderSchema } from "@shared/preferences";
import { RowMenu } from "../../design/core/RowMenu";
import { useShellStore } from "../store";

const ORDER_WORDS: Record<CardOrder, () => string> = {
  urgency: m.uiCardListSortUrgent,
  newest: m.uiCardListSortNewest,
  oldest: m.uiCardListSortOldest,
};

/**
 * The order the open cards stand in, as the word in the card list's head
 * (design skill CardStack, "The list view"; docs/renderer.md, "The cards'
 * order"). The stack and its pager follow the same choice.
 */
export function CardSortMenu() {
  const order = useShellStore((s) => s.cardOrder);
  const setCardOrder = useShellStore((s) => s.setCardOrder);
  return (
    // The trigger's word is the choice alone, so the group says what it sorts.
    // biome-ignore lint/a11y/useSemanticElements: one menu's name, not a form's fieldset
    <span
      role="group"
      aria-label={m.uiCardListSort()}
      data-card-list-sort={order}
      style={{ display: "inline-flex", flexShrink: 0 }}
    >
      <RowMenu
        label={m.uiCardListSort()}
        word={ORDER_WORDS[order]()}
        items={cardOrderSchema.options.map((to) => ({
          id: to,
          label: ORDER_WORDS[to](),
          chosen: to === order,
          onSelect: () => setCardOrder(to),
        }))}
      />
    </span>
  );
}
