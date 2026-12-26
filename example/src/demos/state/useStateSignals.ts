import type { IAnchorListSharedValues } from "@epifanovmd/anchor-list";
import { useMemo } from "react";
import { useSharedValue } from "react-native-reanimated";

/** Сигналы списка на UI-потоке, которые показывает панель. */
export type StateSignals = Required<
  Pick<
    IAnchorListSharedValues,
    | "scrollOffset"
    | "maxScroll"
    | "velocity"
    | "isDragging"
    | "isMomentum"
    | "isAtStart"
    | "isAtEnd"
    | "isNearStart"
    | "isNearEnd"
    | "isWithinMaintainScrollAtEndThreshold"
  >
>;

export const useStateSignals = (): StateSignals => {
  const scrollOffset = useSharedValue(0);
  const maxScroll = useSharedValue(0);
  const velocity = useSharedValue(0);
  const isDragging = useSharedValue(false);
  const isMomentum = useSharedValue(false);
  const isAtStart = useSharedValue(true);
  const isAtEnd = useSharedValue(false);
  const isNearStart = useSharedValue(true);
  const isNearEnd = useSharedValue(false);
  const isWithinMaintainScrollAtEndThreshold = useSharedValue(false);

  return useMemo(
    () => ({
      scrollOffset,
      maxScroll,
      velocity,
      isDragging,
      isMomentum,
      isAtStart,
      isAtEnd,
      isNearStart,
      isNearEnd,
      isWithinMaintainScrollAtEndThreshold,
    }),
    [
      scrollOffset,
      maxScroll,
      velocity,
      isDragging,
      isMomentum,
      isAtStart,
      isAtEnd,
      isNearStart,
      isNearEnd,
      isWithinMaintainScrollAtEndThreshold,
    ],
  );
};
