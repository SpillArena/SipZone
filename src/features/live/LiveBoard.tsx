import { lazy, Suspense } from "react";
import type { RoomView } from "../../../shared/rooms";
import { LiveBus } from "./LiveBus";
import { BusPersonalFeedback } from "./BusPersonalFeedback";
import { BusDrinkConfirmation } from "./BusDrinkConfirmation";
import { BusPhaseIntro } from "./BusPhaseIntro";

// Bussruta is the only open game; the other boards load if a room ever plays one.
const OtherBoard = lazy(() =>
  import("./OtherBoard").then((module) => ({ default: module.OtherBoard })),
);

type Send = (input: Record<string, unknown>) => Promise<boolean>;
export interface BoardProps {
  room: RoomView;
  disabled: boolean;
  send: Send;
}

/** The play area of the Live games that are more than a card on the table. */
export function LiveBoard({ room, disabled, send }: BoardProps) {
  const live = room.live;
  if (!live) return null;
  const props = { room, disabled, send };
  if (live.kind === "bus")
    return (
      <>
        <BusPersonalFeedback view={live} />
        <BusDrinkConfirmation view={live} disabled={disabled} send={send} />
        {live.phaseIntro ? (
          <BusPhaseIntro
            key={live.phaseIntro.id}
            view={live}
            disabled={disabled || Boolean(live.pendingDrinks?.length)}
            send={send}
          />
        ) : (
          <div className="bus-phase-play" key={`${room.code}-${live.phase}`}>
            <LiveBus
              view={live}
              {...props}
              disabled={disabled || Boolean(live.pendingDrinks?.length)}
            />
          </div>
        )}
      </>
    );
  return (
    <Suspense fallback={null}>
      <OtherBoard {...props} />
    </Suspense>
  );
}
