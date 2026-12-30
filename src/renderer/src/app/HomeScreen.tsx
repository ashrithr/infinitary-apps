import { showsStageGreeting } from "@shared/firstRun";
import { memo, useCallback, useRef, useState } from "react";
import { PAGER_GAP } from "../design/cards/CardStack";
import { CARD_MAX_HEIGHT } from "../design/cards/ResponseCard";
import { usePhoneLayout } from "../phone/phoneLayout";
import { FirstRunGate, useGateUp } from "./FirstRunGate";
import { useListening } from "./HomeMate";
import { useCommandKeys } from "./keyHints";
import { useCardUp } from "./LastTurn";
import { StageGreeting } from "./StageGreeting";
import { CardLayer } from "./stage/CardLayer";
import { STAGE_TOP } from "./stage/entryView";
import { PutAsideMenu } from "./stage/PutAsideMenu";
import { useShellStore } from "./store";

/**
 * Stage layer: cards, the first-launch gate, and the screen label. Lives in
 * the inset stage. The gate mounts while it is open or still dissolving;
 * it never takes the stage from a card (a card is the host's or the
 * Firstmate's word, and outranks the caption).
 */
export const HomeScreen = memo(function HomeScreen() {
  const firstRun = useShellStore((s) => s.firstRun);
  const gateUp = useGateUp();
  const showCards = useCardUp();
  const greetingShown = showsStageGreeting(firstRun, showCards);
  // The card layer outlives the stack by the last card's drop (CardLayer's `onEmptied`).
  const [layerUp, setLayerUp] = useState(showCards);
  if (showCards && !layerUp) setLayerUp(true);
  const emptied = useCallback(() => setLayerUp(false), []);
  const listening = useListening();
  const phone = usePhoneLayout();
  const screenLabel = showCards ? "Working" : listening ? "Listening" : "Null state"; // i18n-exempt: not shown, screen name for the design tools
  return (
    <div
      data-screen-label={screenLabel}
      style={{ position: "absolute", inset: 0, pointerEvents: showCards ? "auto" : "none" }}
    >
      {!showCards && !greetingShown && <GateLayer open={gateUp} />}
      {greetingShown && <StageGreeting />}
      {(showCards || layerUp) && <CardLayer onEmptied={emptied} />}
      {!showCards && !layerUp && !greetingShown && !gateUp && !phone && <PutAsideOnEmptyStage />}
    </div>
  );
});

/** With no card up, the cards put aside wait where a card's pager stands. */
function PutAsideOnEmptyStage() {
  const keys = useCommandKeys("cards.minimize-all");
  return (
    <div
      style={{
        position: "fixed",
        left: "50%",
        top: `calc(${STAGE_TOP} + ${CARD_MAX_HEIGHT} / 2 + ${PAGER_GAP}px)`,
        transform: "translateX(-50%)",
        // The empty stage lets the pointer through to what stands behind it.
        pointerEvents: "auto",
      }}
    >
      <PutAsideMenu keys={keys} />
    </div>
  );
}

/** Keeps the gate mounted through its dissolve after it closes. */
function GateLayer({ open }: { open: boolean }) {
  const everOpen = useRef(open);
  if (open) everOpen.current = true;
  return everOpen.current ? <FirstRunGate /> : null;
}
