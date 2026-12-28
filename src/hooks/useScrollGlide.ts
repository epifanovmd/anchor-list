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

import { resolveTargetShift } from "../core/scroll/own-shift";
import {
  easeGlide,
  easeRetarget,
  getEndOffset,
  getGlideOffset,
  stepFollow,
} from "../core/scroll/scroll-glide";
import { useOwnShift } from "./useOwnShift";

/** Сколько идёт ход, мс. */
const GLIDE_MS = 300;
/**
 * Сколько лента ждёт начала хода, мс.
 *
 * Между просьбой и стартом новое сообщение измеряется — это несколько кадров.
 * Предел нужен на случай, если ход так и не начнётся.
 */
const HOLD_MS = 250;
/**
 * Сколько ленту не трогают после мгновенного прыжка, мс.
 *
 * Прыжок делает нативный слой, а смещение на UI-поток приходит следом. Отступ,
 * поехавший в этом промежутке, сдвинул бы ленту от прежнего места — и вернул бы
 * её туда. Столько же идёт клавиатура: закрывшись до конца, она не должна
 * сдвинуть строку, к которой только что перешли.
 */
const JUMP_SETTLE_MS = 300;
/**
 * Часы следования, мс: счётчик кадров, а не длительность — ход кончается, когда
 * лента догнала конец.
 */
const FOLLOW_CLOCK_MS = 600_000;
/** Кадр, если прошлого ещё не было, мс. */
const DEFAULT_FRAME_MS = 1000 / 60;
/** Меньшая смена высоты контента — округление, а не новая цель, px. */
const SAME_HEIGHT = 0.5;

const IDLE = 0;
const HELD = 1;
const GLIDING = 2;
/** Прыгнули к концу: лента стоит у него, даже если он ещё едет. */
const PINNED = 3;
/** Прыгнули к строке: смещение вот-вот станет новым. */
const JUMPED = 4;
/** Цель хода — конец контента, где бы он ни был. */
const TO_END = -1;
/** Догоняем растущий конец; см. {@link stepFollow}. */
const FOLLOWING = 5;

export interface IScrollGlideOptions {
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
  /** Конец растёт порциями: ход за ним не перезапускается, а сохраняет скорость. */
  followsGrowth: boolean;
  /** Собственный сдвиг списка: ушёл в нативный слой и двигает смещение сам. */
  scrollAdjust: SharedValue<number>;
}

export interface IScrollGlide {
  /** Лента едет к цели или вот-вот поедет: смещение — не дело отступа. */
  isGliding: SharedValue<boolean>;
  /** Ход скоро начнётся: до него ленту никто не двигает. */
  hold: () => void;
  /** Поехать к смещению; без него — к концу контента. */
  start: (target?: number) => void;
  /** То же, что `isGliding`, для JS: по часам, без вопроса UI-потоку. */
  isBusy: () => boolean;
  /** Нативный слой прыгает сам к смещению; без него — к концу. */
  jump: (target?: number) => void;
}

/**
 * Анимированный ход ленты на UI-потоке.
 *
 * Зачем свой, а не нативная анимация. Цель ей задают один раз, а вокруг всё
 * движется: клавиатура закрывается, поле ввода схлопывается, сверху приходит
 * история. Нижний отступ в это время сам ведёт смещение, и двое на одном
 * скролле мешали друг другу — переход к сообщению при закрывающейся клавиатуре не
 * случался вовсе. Android к тому же не отменяет начатую анимацию мгновенным
 * скроллом и теряет её от чужого сдвига.
 *
 * Здесь ленту двигает кто-то один, а конец и собственный сдвиг списка читаются
 * каждый кадр. Палец забирает ленту сразу. Контент подрос посреди хода к концу —
 * ход продолжается от нынешнего места к новому.
 */
export const useScrollGlide = ({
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
  followsGrowth,
}: IScrollGlideOptions): IScrollGlide => {
  const phase = useSharedValue(IDLE);
  const time = useSharedValue(0);
  const from = useSharedValue(0);
  const isRetargeted = useSharedValue(false);
  /** Последнее запрошенное смещение: нативное отстаёт от него на кадр. */
  const requested = useSharedValue(0);
  /** Куда едем; {@link TO_END} — к концу. */
  const target = useSharedValue(TO_END);
  const baseAtStart = useSharedValue(0);
  /** Скорость хода, px/с, и показание часов на прошлом кадре. */
  const velocity = useSharedValue(0);
  const clock = useSharedValue(0);
  const ownShift = useOwnShift(scrollAdjust, scrollOffset);
  /** Сдвиг, бывший в пути на старте: в цели он уже учтён, раскладка новая. */
  const knownShift = useSharedValue(0);
  const holdTimer = useRef<ReturnType<typeof setTimeout> | undefined>(
    undefined,
  );
  const isGliding = useDerivedValue(() => phase.value !== IDLE);
  /** До этого момента смещение ставит ход. */
  const busyUntil = useRef(0);
  const isBusy = useCallback(() => Date.now() < busyUntil.current, []);

  const begin = useCallback(
    (to: number) => {
      "worklet";

      // Конец и так читается каждый кадр: перезапуск только сбил бы скорость.
      if (phase.value === FOLLOWING && to === TO_END) return;

      if (
        followsGrowth &&
        phase.value === GLIDING &&
        to === TO_END &&
        target.value === TO_END
      ) {
        phase.value = FOLLOWING;
        // Без пропущенного кадра: первое показание часов — уже целый кадр хода.
        clock.value = -DEFAULT_FRAME_MS;
        time.value = 0;
        time.value = withTiming(FOLLOW_CLOCK_MS, {
          duration: FOLLOW_CLOCK_MS,
          easing: t => t,
        });

        return;
      }

      const wasGliding = phase.value === GLIDING || phase.value === FOLLOWING;

      from.value = wasGliding ? requested.value : scrollOffset.value;
      requested.value = from.value;
      isRetargeted.value = wasGliding;
      target.value = to;
      baseAtStart.value =
        totalSize.value +
        contentOrigin.value +
        footerSize.value +
        anchoredEndSpaceSize.value;
      // Сдвиг, случившийся до начала хода, в место старта уже входит.
      if (!wasGliding) ownShift.take();
      knownShift.value = ownShift.state.value.pending;
      phase.value = GLIDING;
      velocity.value = 0;
      clock.value = 0;
      time.value = 0;
      time.value = withTiming(1, { duration: GLIDE_MS, easing: t => t });
    },
    [
      phase,
      from,
      requested,
      scrollOffset,
      isRetargeted,
      target,
      baseAtStart,
      totalSize,
      contentOrigin,
      footerSize,
      anchoredEndSpaceSize,
      ownShift,
      knownShift,
      time,
      velocity,
      clock,
      followsGrowth,
    ],
  );

  /** Забрать дошедший сдвиг и подвинуть за ним цель. */
  const takeShift = useCallback(() => {
    "worklet";

    const applied = ownShift.take(requested.value);
    const next = resolveTargetShift({
      applied,
      known: knownShift.value,
      pending: ownShift.state.value.pending,
    });

    knownShift.value = next.known;
    if (target.value !== TO_END) target.value += next.shift;

    return applied;
  }, [ownShift, requested, knownShift, target]);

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
      if (frame.phase === IDLE) {
        // Сдвиг надо заметить и в покое: к началу хода он уже в смещении.
        ownShift.take();

        return;
      }

      if (frame.isDragging) {
        phase.value = IDLE;
        cancelAnimation(time);

        return;
      }

      const end = getEndOffset({
        baseHeight: frame.base,
        insetEnd: frame.inset,
        scrollLength: frame.length,
      });
      const move = (offset: number) => {
        requested.value = offset;
        if (horizontal) scrollTo(scrollRef, offset, 0, false);
        else scrollTo(scrollRef, 0, offset, false);
      };

      if (frame.phase === PINNED || frame.phase === JUMPED) {
        // Не просто стоять в стороне: команда отступа, отправленная до прыжка,
        // на Android доходит после него и возвращала ленту назад.
        takeShift();
        move(target.value === TO_END ? end : Math.min(target.value, end));
      }
      if (frame.phase === FOLLOWING) {
        requested.value += takeShift();

        const elapsed = frame.time - clock.value;

        // Реакция срабатывает и на раскладку посреди кадра: шаг — только по часам.
        if (elapsed <= 0) return;
        clock.value = frame.time;

        const next = stepFollow({
          offset: requested.value,
          velocity: velocity.value,
          end,
          elapsed,
        });

        velocity.value = next.velocity;
        move(next.offset);

        if (next.velocity === 0) {
          phase.value = IDLE;
          cancelAnimation(time);
        }

        return;
      }
      if (frame.phase !== GLIDING) return;

      // Свой сдвиг двигает смещение вместе с контентом: начало пути едет с ним.
      const shift = takeShift();

      if (shift !== 0) {
        from.value += shift;
        requested.value += shift;
        baseAtStart.value += shift;
      }

      if (
        target.value === TO_END &&
        Math.abs(
          frame.base - baseAtStart.value - ownShift.state.value.pending,
        ) > SAME_HEIGHT
      ) {
        begin(TO_END);

        return;
      }

      const progress = isRetargeted.value
        ? easeRetarget(frame.time)
        : easeGlide(frame.time);

      const offset = getGlideOffset({
        from: from.value,
        end: target.value === TO_END ? end : Math.min(target.value, end),
        progress,
      });
      const elapsed = (frame.time - clock.value) * GLIDE_MS;

      // Со скоростью, на которой ход застанет новый конец, он и продолжится.
      if (elapsed > 0) {
        velocity.value = ((offset - requested.value) / elapsed) * 1000;
        clock.value = frame.time;
      }
      move(offset);

      // Доехав до строки, лента ещё немного стоит на ней: клавиатура, тронувшаяся
      // посреди хода, могла не доехать.
      if (frame.time >= 1) {
        phase.value = target.value === TO_END ? IDLE : JUMPED;
      }
    },
  );

  const clearHold = useCallback(() => {
    if (holdTimer.current !== undefined) clearTimeout(holdTimer.current);
    holdTimer.current = undefined;
  }, []);

  /** Выйти из фазы через время, если в ней ещё стоим. */
  const release = useCallback(
    (current: number, ms: number) => {
      busyUntil.current = Date.now() + ms;
      holdTimer.current = setTimeout(() => {
        holdTimer.current = undefined;
        runOnUI(() => {
          "worklet";

          if (phase.value === current) phase.value = IDLE;
        })();
      }, ms);
    },
    [phase],
  );

  /** Встать в фазу на время, если за него не случится ничего другого. */
  const enter = useCallback(
    (next: number, ms: number, to = TO_END) => {
      clearHold();
      runOnUI(() => {
        "worklet";

        if (next === HELD && phase.value !== IDLE) return;

        cancelAnimation(time);
        phase.value = next;
        if (next === HELD) return;

        ownShift.take();
        knownShift.value = ownShift.state.value.pending;
        target.value = to;
        requested.value = to === TO_END ? scrollOffset.value : to;
      })();
      release(next, ms);
    },
    [
      clearHold,
      phase,
      time,
      release,
      ownShift,
      knownShift,
      target,
      requested,
      scrollOffset,
    ],
  );

  const hold = useCallback(() => enter(HELD, HOLD_MS), [enter]);

  const start = useCallback(
    (to?: number) => {
      clearHold();
      runOnUI(begin)(to === undefined ? TO_END : Math.max(0, to));
      release(JUMPED, GLIDE_MS + JUMP_SETTLE_MS);
    },
    [clearHold, begin, release],
  );

  const jump = useCallback(
    (to?: number) =>
      to === undefined
        ? enter(PINNED, JUMP_SETTLE_MS)
        : enter(JUMPED, JUMP_SETTLE_MS, Math.max(0, to)),
    [enter],
  );

  useEffect(() => clearHold, [clearHold]);

  return useMemo(
    () => ({ isGliding, isBusy, hold, start, jump }),
    [isGliding, isBusy, hold, start, jump],
  );
};
