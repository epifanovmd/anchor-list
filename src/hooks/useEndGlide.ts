import { useCallback, useEffect, useMemo, useRef } from "react";
import type Animated from "react-native-reanimated";
import type { AnimatedRef, SharedValue } from "react-native-reanimated";
import {
  cancelAnimation,
  runOnUI,
  scrollTo,
  useAnimatedReaction,
  useDerivedValue,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";

import {
  easeGlide,
  easeRetarget,
  getEndOffset,
  getGlideOffset,
} from "../core/scroll/end-glide";

/** Сколько идёт ход к концу, мс. */
const GLIDE_MS = 300;
/**
 * Сколько лента ждёт начала хода, мс.
 *
 * Между просьбой и стартом новое сообщение измеряется — это несколько кадров.
 * Предел нужен на случай, если ход так и не начнётся.
 */
const HOLD_MS = 250;
/** Меньшая смена высоты контента — округление, а не новая цель, px. */
const SAME_HEIGHT = 0.5;

const IDLE = 0;
const HELD = 1;
const GLIDING = 2;

export interface IEndGlideOptions {
  insetEnd: SharedValue<number> | undefined;
  totalSize: SharedValue<number>;
  contentOrigin: SharedValue<number>;
  footerSize: SharedValue<number>;
  anchoredEndSpaceSize: SharedValue<number>;
  scrollLength: SharedValue<number>;
  scrollRef: AnimatedRef<Animated.ScrollView>;
  horizontal: boolean;
  scrollOffset: SharedValue<number>;
  isDragging: SharedValue<boolean>;
  /** Собственный сдвиг списка: ушёл в нативный слой и двигает смещение сам. */
  scrollAdjust: SharedValue<number>;
}

export interface IEndGlide {
  /** Лента едет к концу или вот-вот поедет: смещение — не дело отступа. */
  isHeadingToEnd: SharedValue<boolean>;
  /** Ход скоро начнётся: до него ленту никто не двигает. */
  hold: () => void;
  start: () => void;
  stop: () => void;
}

/**
 * Анимированный ход к концу контента на UI-потоке.
 *
 * Зачем свой: у нативной анимации цель задана в момент команды, а конец в это
 * время едет. Отправка многострочного сообщения схлопывает поле ввода, нижний
 * отступ сжимается те же четверть секунды — и лента приезжала не туда, либо её
 * ход обрывал отступ, везущий смещение за панелью. Здесь конец читается каждый
 * кадр, а двигает ленту кто-то один.
 *
 * Палец забирает ленту сразу. Контент подрос посреди хода — ход продолжается
 * от нынешнего места к новому концу.
 */
export const useEndGlide = ({
  insetEnd,
  totalSize,
  contentOrigin,
  footerSize,
  anchoredEndSpaceSize,
  scrollLength,
  scrollRef,
  horizontal,
  scrollOffset,
  isDragging,
  scrollAdjust,
}: IEndGlideOptions): IEndGlide => {
  const phase = useSharedValue(IDLE);
  const time = useSharedValue(0);
  const from = useSharedValue(0);
  const isRetargeted = useSharedValue(false);
  /** Последнее запрошенное смещение: нативное отстаёт от него на кадр. */
  const requested = useSharedValue(0);
  const baseAtStart = useSharedValue(0);
  const adjustAtStart = useSharedValue(0);
  const holdTimer = useRef<ReturnType<typeof setTimeout> | undefined>(
    undefined,
  );
  const isHeadingToEnd = useDerivedValue(() => phase.value !== IDLE);

  const begin = useCallback(() => {
    "worklet";

    const wasGliding = phase.value === GLIDING;

    from.value = wasGliding ? requested.value : scrollOffset.value;
    requested.value = from.value;
    isRetargeted.value = wasGliding;
    baseAtStart.value =
      totalSize.value +
      contentOrigin.value +
      footerSize.value +
      anchoredEndSpaceSize.value;
    adjustAtStart.value = scrollAdjust.value;
    phase.value = GLIDING;
    time.value = 0;
    time.value = withTiming(1, { duration: GLIDE_MS, easing: t => t });
  }, [
    phase,
    from,
    requested,
    scrollOffset,
    isRetargeted,
    baseAtStart,
    totalSize,
    contentOrigin,
    footerSize,
    anchoredEndSpaceSize,
    adjustAtStart,
    scrollAdjust,
    time,
  ]);

  useAnimatedReaction(
    () => ({
      phase: phase.value,
      time: time.value,
      adjust: scrollAdjust.value,
      isDragging: isDragging.value,
      base:
        totalSize.value +
        contentOrigin.value +
        footerSize.value +
        anchoredEndSpaceSize.value,
      inset: insetEnd?.value ?? 0,
      length: scrollLength.value,
    }),
    frame => {
      if (frame.phase === IDLE) return;

      if (frame.isDragging) {
        phase.value = IDLE;
        cancelAnimation(time);

        return;
      }

      if (frame.phase !== GLIDING) return;

      // Свой сдвиг двигает смещение вместе с контентом: начало пути едет с ним.
      const shift = frame.adjust - adjustAtStart.value;

      if (shift !== 0) {
        from.value += shift;
        requested.value += shift;
        baseAtStart.value += shift;
        adjustAtStart.value = frame.adjust;
      }

      if (Math.abs(frame.base - baseAtStart.value) > SAME_HEIGHT) {
        begin();

        return;
      }

      const end = getEndOffset({
        baseHeight: frame.base,
        insetEnd: frame.inset,
        scrollLength: frame.length,
      });
      const progress = isRetargeted.value
        ? easeRetarget(frame.time)
        : easeGlide(frame.time);
      const offset = getGlideOffset({ from: from.value, end, progress });

      requested.value = offset;
      if (horizontal) scrollTo(scrollRef, offset, 0, false);
      else scrollTo(scrollRef, 0, offset, false);

      if (frame.time >= 1) phase.value = IDLE;
    },
  );

  const clearHold = useCallback(() => {
    if (holdTimer.current !== undefined) clearTimeout(holdTimer.current);
    holdTimer.current = undefined;
  }, []);

  const hold = useCallback(() => {
    clearHold();
    runOnUI(() => {
      "worklet";

      if (phase.value === IDLE) phase.value = HELD;
    })();
    holdTimer.current = setTimeout(() => {
      holdTimer.current = undefined;
      runOnUI(() => {
        "worklet";

        if (phase.value === HELD) phase.value = IDLE;
      })();
    }, HOLD_MS);
  }, [clearHold, phase]);

  const start = useCallback(() => {
    clearHold();
    runOnUI(begin)();
  }, [clearHold, begin]);

  const stop = useCallback(() => {
    clearHold();
    runOnUI(() => {
      "worklet";

      phase.value = IDLE;
      cancelAnimation(time);
    })();
  }, [clearHold, phase, time]);

  useEffect(() => clearHold, [clearHold]);

  return useMemo(
    () => ({ isHeadingToEnd, hold, start, stop }),
    [isHeadingToEnd, hold, start, stop],
  );
};
