import { useEffect, useMemo } from "react";
import type { SharedValue } from "react-native-reanimated";
import { useSharedValue } from "react-native-reanimated";

import type { IBlankFrames, IListCoverage } from "../perf";
import { createBlankFrames, listPerf } from "../perf";

/** Источник нарисованного: сообщает о каждом коммите, пока идёт замер. */
export interface ICoverageSource {
  setCoverageListener: (
    listener: ((coverage: IListCoverage) => void) | undefined,
  ) => void;
}

/** Проба пустот: чем закрыт контент и что по кадрам насчитано. */
export interface IBlankProbe {
  /** `undefined` — замер выключен или коммита ещё не было. */
  coverage: SharedValue<IListCoverage | undefined>;
  counted: SharedValue<IBlankFrames>;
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
 * обработчик скролла на UI-потоке сверяет с ними каждый кадр. Числа копятся там
 * же и забираются раз в окно. Выключенный замер стоит одной проверки на кадр.
 */
export const useBlankProbe = (source: ICoverageSource): IBlankProbe => {
  const coverage = useSharedValue<IListCoverage | undefined>(undefined);
  const counted = useSharedValue<IBlankFrames>(createBlankFrames());

  useEffect(() => {
    source.setCoverageListener(next => {
      coverage.value = next;
    });

    const removeCollector = listPerf.addCollector(() => {
      const { frames, blankFrames, sumPx, maxPx } = counted.value;

      if (frames === 0) return;

      counted.value = createBlankFrames();
      listPerf.count("paintFrames", frames);
      listPerf.count("paintBlankFrames", blankFrames);
      listPerf.merge("paintBlankPx", blankFrames, sumPx, maxPx);
    });

    return () => {
      source.setCoverageListener(undefined);
      removeCollector();
    };
  }, [source, coverage, counted]);

  return useMemo(() => ({ coverage, counted }), [coverage, counted]);
};
