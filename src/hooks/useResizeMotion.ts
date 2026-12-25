import { useLayoutEffect, useMemo, useRef } from "react";
import type { SharedValue } from "react-native-reanimated";
import { useSharedValue, withTiming } from "react-native-reanimated";

import { easeResize } from "../core/layout/resize-easing";
import { useListSignals } from "./useListSignals";

/**
 * Одна величина плавного изменения размера: накопленная поправка из раскладки и
 * встречный ход на UI-потоке. Остаток пути — их сумма, в покое ноль.
 *
 * Поправка встаёт в стиль слота вместе с позицией, одним коммитом, и потому
 * кадр новой раскладки неотличим от прошлого. Дальше её гасит ход — откуда бы
 * он ни начинал: новая порция посреди перехода просто отодвигает цель.
 */
export interface IResizeTrack {
  offset: number;
  motion: SharedValue<number>;
  /**
   * Та же поправка для worklet-ов.
   *
   * Из замыкания её брать нельзя: Reanimated обновляет его после отрисовки, и
   * остаток пути на кадр выходил бы без новой порции — подпись и аватар
   * проваливались бы к ещё не открытому концу строки. Записанная вместе с ходом,
   * она доходит вместе с ним.
   */
  base: SharedValue<number>;
}

export interface IResizeMotion {
  /** Место строки на экране. */
  shift: IResizeTrack;
  /** Ещё не открытая часть выросшей строки. */
  reveal: IResizeTrack;
}

/** Ход, гасящий поправку. */
const useTrack = (offset: number, duration: number): IResizeTrack => {
  const motion = useSharedValue(0);
  const base = useSharedValue(0);
  const applied = useRef(0);

  // До отрисовки: ход обязан тронуться вместе с кадром, в котором поправка
  // появилась, у всех строк разом.
  useLayoutEffect(() => {
    if (applied.current === offset) return;

    applied.current = offset;
    base.value = offset;
    motion.value = withTiming(-offset, {
      duration,
      easing: easeResize,
    });
  }, [offset, duration, motion, base]);

  return useMemo(() => ({ offset, motion, base }), [offset, motion, base]);
};

/** Плавное изменение размера одного контейнера. */
export const useResizeMotion = (
  id: number,
  duration: number,
): IResizeMotion => {
  const names = useMemo(
    () => [`containerShift${id}`, `containerReveal${id}`] as const,
    [id],
  );
  const [shiftOffset = 0, revealOffset = 0] = useListSignals(names);
  const shift = useTrack(shiftOffset, duration);
  const reveal = useTrack(revealOffset, duration);

  return useMemo(() => ({ shift, reveal }), [shift, reveal]);
};
