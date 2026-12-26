import { useCallback, useMemo } from "react";
import type { SharedValue } from "react-native-reanimated";
import { useSharedValue } from "react-native-reanimated";

import { isShiftApplied } from "../core/scroll/own-shift";

/** Собственный сдвиг списка глазами того, кто ставит смещение каждый кадр. */
export interface IOwnShift {
  /** Сдвиг, который ещё не виден в смещении. */
  pending: SharedValue<number>;
  /**
   * Забрать дошедший сдвиг; ноль — забирать нечего.
   *
   * @param requested смещение, которое запросили сами кадром раньше; без него —
   * то, на котором сдвиг заметили.
   */
  take: (requested?: number) => number;
}

/**
 * Дольше сдвиг не ждём, мс.
 *
 * Нативный слой применяет его за кадр-другой. Не проявился — значит, был
 * учтён ещё до того, как его заметили; прибавь его теперь, и ход к сообщению
 * промахнулся бы ровно на него.
 */
const SHIFT_TIMEOUT_MS = 60;

/** Учёт собственного сдвига; само правило — в {@link isShiftApplied}. */
export const useOwnShift = (
  scrollAdjust: SharedValue<number>,
  scrollOffset: SharedValue<number>,
): IOwnShift => {
  const pending = useSharedValue(0);
  const seen = useSharedValue(0);
  const since = useSharedValue(0);
  /** Смещение, на котором сдвиг заметили. */
  const noticedAt = useSharedValue(0);

  const take = useCallback(
    (requested?: number) => {
      "worklet";

      const now = Date.now();

      if (scrollAdjust.value !== seen.value) {
        pending.value += scrollAdjust.value - seen.value;
        seen.value = scrollAdjust.value;
        since.value = now;
        noticedAt.value = scrollOffset.value;
      }

      const shift = pending.value;

      if (shift === 0) return 0;

      if (now - since.value > SHIFT_TIMEOUT_MS) {
        pending.value = 0;

        return 0;
      }

      if (
        !isShiftApplied({
          requested: requested ?? noticedAt.value,
          scroll: scrollOffset.value,
          shift,
        })
      ) {
        return 0;
      }

      pending.value = 0;

      return shift;
    },
    [scrollAdjust, scrollOffset, pending, seen, since, noticedAt],
  );

  return useMemo(() => ({ pending, take }), [pending, take]);
};
