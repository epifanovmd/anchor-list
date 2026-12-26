import { useCallback, useEffect, useMemo } from "react";
import type { SharedValue } from "react-native-reanimated";
import { useSharedValue } from "react-native-reanimated";

import type { IBlankFrames, IListCoverage, IListPerfRecorder } from "../perf";
import {
  addBlankFrame,
  createBlankFrames,
  getBlankPx,
  listPerf,
} from "../perf";

export interface IBlankProbeOptions {
  perf: IListPerfRecorder;
  scrollOffset: SharedValue<number>;
  /** Размер вьюпорта вдоль оси скролла. */
  scrollLength: SharedValue<number>;
  insetEnd: SharedValue<number> | undefined;
}

export interface IBlankProbe {
  /** Worklet: сверить кадр с нарисованным. */
  check: () => void;
  /** Что закоммичено; `undefined` — замер выключен. */
  setCoverage: (coverage: IListCoverage | undefined) => void;
}

/**
 * Пустоты, какими их видит глаз.
 *
 * Зачем нужна: замер из JS сверяет вьюпорт с привязкой контейнеров, и делает
 * это в начале прохода. Обе половины неверны. Привязка — это намерение: до
 * экрана строки доходят после рендера и коммита. А пока JS занят рендером, то
 * есть ровно тогда, когда на экране пустота, проходов нет вовсе, и считать её
 * некому: по записи экрана бывал пуст на две трети кадр, о котором отчёт писал
 * «пустоты нет».
 *
 * Как устроена: ядро после каждого коммита отдаёт отрезки закрытых строк, а
 * обход кадров на UI-потоке сверяет с ними каждый. Числа копятся там же и
 * забираются раз в окно.
 */
export const useBlankProbe = ({
  perf,
  scrollOffset,
  scrollLength,
  insetEnd,
}: IBlankProbeOptions): IBlankProbe => {
  const coverage = useSharedValue<IListCoverage | undefined>(undefined);
  const counted = useSharedValue<IBlankFrames>(createBlankFrames());
  /** Смещение, при котором кадр сверяли в прошлый раз. */
  const checkedOffset = useSharedValue(0);

  useEffect(
    () =>
      listPerf.addCollector(() => {
        const { frames, blankFrames, sumPx, maxPx } = counted.value;

        if (frames === 0) return;

        counted.value = createBlankFrames();
        perf.count("paintFrames", frames);
        perf.count("paintBlankFrames", blankFrames);
        perf.merge("paintBlankPx", blankFrames, sumPx, maxPx);
      }),
    [perf, counted],
  );

  const check = useCallback(() => {
    "worklet";

    if (!coverage.value) return;

    const offset = scrollOffset.value;
    const px = getBlankPx(
      coverage.value,
      offset,
      scrollLength.value - (insetEnd?.value ?? 0),
    );

    counted.value = addBlankFrame(counted.value, {
      isMoving: offset !== checkedOffset.value,
      px,
    });
    checkedOffset.value = offset;
  }, [coverage, scrollOffset, scrollLength, insetEnd, counted, checkedOffset]);

  const setCoverage = useCallback(
    (next: IListCoverage | undefined) => {
      coverage.value = next;
    },
    [coverage],
  );

  return useMemo(() => ({ check, setCoverage }), [check, setCoverage]);
};
