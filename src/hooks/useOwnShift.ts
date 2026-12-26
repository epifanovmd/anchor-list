import { useCallback, useMemo } from "react";
import type { SharedValue } from "react-native-reanimated";
import { useSharedValue } from "react-native-reanimated";

import type { IOwnShiftState } from "../core/scroll/own-shift";
import { OWN_SHIFT_IDLE, takeOwnShift } from "../core/scroll/own-shift";

/** Собственный сдвиг списка глазами того, кто ставит смещение каждый кадр. */
export interface IOwnShift {
  /** Учёт; `pending` в нём — сдвиг, который ещё не виден в смещении. */
  state: SharedValue<IOwnShiftState>;
  /**
   * Забрать дошедший сдвиг; ноль — забирать нечего.
   *
   * @param requested смещение, которое запросили сами кадром раньше; без него —
   * то, на котором сдвиг заметили.
   */
  take: (requested?: number) => number;
}

/** Учёт собственного сдвига; само правило — в {@link takeOwnShift}. */
export const useOwnShift = (
  scrollAdjust: SharedValue<number>,
  scrollOffset: SharedValue<number>,
): IOwnShift => {
  const state = useSharedValue(OWN_SHIFT_IDLE);

  const take = useCallback(
    (requested?: number) => {
      "worklet";

      const taken = takeOwnShift(state.value, {
        adjust: scrollAdjust.value,
        now: Date.now(),
        requested,
        scroll: scrollOffset.value,
      });

      state.value = taken.state;

      return taken.shift;
    },
    [scrollAdjust, scrollOffset, state],
  );

  return useMemo(() => ({ state, take }), [state, take]);
};
