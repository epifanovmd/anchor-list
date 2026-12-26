import { useCallback, useMemo, useRef } from "react";
import type { View } from "react-native";
import type Animated from "react-native-reanimated";
import type { AnimatedRef, SharedValue } from "react-native-reanimated";
import {
  measure,
  useAnimatedRef,
  useSharedValue,
} from "react-native-reanimated";
import { scheduleOnRN } from "react-native-worklets";

import type { ITrackedRow } from "../core";
import { getExpectedScroll } from "../core";
import type { IExpectedShift } from "../model";
import type {
  IListPerfRecorder,
  IPlaceGate,
  IRowWatch,
  IScreenNode,
} from "../perf";
import { getPlaceInContent, passPlace, watchRow } from "../perf";

export interface IRowProbeOptions {
  perf: IListPerfRecorder;
  /** Узел, неподвижный в контенте: от него отсчитывается место строки. */
  contentRef: AnimatedRef<Animated.View>;
  scrollOffset: SharedValue<number>;
  /** Сдвиг, о котором нативный слой уже попросили. */
  expectedShift: SharedValue<IExpectedShift>;
  /** Размер вьюпорта вдоль оси скролла. */
  scrollLength: SharedValue<number>;
  isDragging: SharedValue<boolean>;
  isMomentum: SharedValue<boolean>;
  /** Лента едет к цели сама. */
  isGliding: SharedValue<boolean>;
  insetEnd: SharedValue<number> | undefined;
  horizontal: boolean;
}

export interface IRowProbe {
  /** Worklet: где строка на этом кадре. */
  check: () => void;
  /** Раскладка закоммичена, и задача, сделавшая её, кончается. */
  onCommit: () => void;
  /** За кем следить; без строки или узла — ни за кем. */
  track: (row?: ITrackedRow, node?: IScreenNode) => void;
}

/**
 * Не дёрнулась ли лента — по месту одной строки.
 *
 * Зачем нужна: рывок в один-два кадра расчётом списка не виден — по расчёту всё
 * на месте. Поэтому место строки каждый кадр спрашивается у нативной раскладки.
 *
 * Под пальцем и на инерции молчит: там строку везёт пользователь, и отличить
 * рывок от его движения не по чему.
 */
export const useRowProbe = ({
  perf,
  contentRef,
  scrollOffset,
  expectedShift,
  scrollLength,
  isDragging,
  isMomentum,
  isGliding,
  insetEnd,
  horizontal,
}: IRowProbeOptions): IRowProbe => {
  const rowRef = useAnimatedRef<View>();
  const rowNode = useRef<IScreenNode | undefined>(undefined);
  const tracked = useSharedValue<ITrackedRow | undefined>(undefined);
  const watch = useSharedValue<IRowWatch | undefined>(undefined);
  const gate = useSharedValue<IPlaceGate | undefined>(undefined);
  /** Номер последнего коммита, дошедшего до экрана. */
  const commit = useSharedValue(0);
  const commits = useRef(0);

  const report = useCallback(
    (drift: number, jerk: number) => {
      if (drift > 0) {
        perf.count("rowDrift");
        perf.sample("rowDriftPx", drift);
      }
      if (jerk > 0) {
        perf.count("rowJerk");
        perf.sample("rowJerkPx", jerk);
      }
    },
    [perf],
  );

  const check = useCallback(() => {
    "worklet";

    const row = tracked.value;

    if (!row || isDragging.value || isMomentum.value) {
      watch.value = undefined;
      gate.value = undefined;

      return;
    }

    const box = measure(rowRef);
    const content = measure(contentRef);

    if (!box || !content) return;

    const now = Date.now();
    const next = passPlace(gate.value, {
      commit: commit.value,
      now,
      offset: scrollOffset.value,
      place: getPlaceInContent(box, content, horizontal),
    });

    gate.value = next;

    // Смещение сдвинется вместе с монтированием: сдвиг, о котором уже попросили,
    // считается сделанным.
    const start =
      next.shown - getExpectedScroll(scrollOffset.value, expectedShift.value);
    const end = start + (horizontal ? box.width : box.height);

    // Переход увёз строку за экран: рывка её уже не увидеть, а контейнер вот-вот
    // займёт другая. Улетевшая сама по себе — другое дело, это и есть сдвиг.
    if (isGliding.value && (end <= 0 || start >= scrollLength.value)) {
      watch.value = undefined;

      return;
    }

    const watched = watchRow(watch.value, {
      epoch: row.epoch,
      inset: insetEnd?.value ?? 0,
      isHeld: row.isHeld && !isGliding.value,
      key: row.key,
      now,
      place: start,
    });

    watch.value = watched.watch;

    const { result } = watched;

    if (result && (result.drift > 0 || result.jerk > 0)) {
      scheduleOnRN(report, result.drift, result.jerk);
    }
  }, [
    tracked,
    watch,
    gate,
    commit,
    isDragging,
    isMomentum,
    isGliding,
    rowRef,
    contentRef,
    scrollOffset,
    expectedShift,
    scrollLength,
    horizontal,
    insetEnd,
    report,
  ]);

  const track = useCallback(
    (row?: ITrackedRow, node?: IScreenNode) => {
      if (row && node && node !== rowNode.current) {
        // Узел и строка доходят до UI-потока порознь: кадр между ними увидел бы
        // новый узел на месте прежнего — рывок, которого не было.
        tracked.value = undefined;
        gate.value = undefined;
        rowRef(node as unknown as View);
      }

      rowNode.current = node;
      tracked.value = node && row;
    },
    [rowRef, tracked, gate],
  );

  const onCommit = useCallback(() => {
    commits.current++;
    commit.value = commits.current;
  }, [commit]);

  return useMemo(() => ({ check, onCommit, track }), [check, onCommit, track]);
};
