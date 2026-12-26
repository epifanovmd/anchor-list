import { useCallback, useMemo } from "react";
import { useSharedValue } from "react-native-reanimated";
import { scheduleOnRN } from "react-native-worklets";

import type { IListPerfRecorder, IPaintMarks } from "../perf";

export interface IPaintProbe {
  /** Worklet: кадр начался — отмеченное прошлым коммитом уже на экране. */
  check: () => void;
  /** Коммит довёл до экрана то, что началось в эти моменты. */
  mark: (marks: IPaintMarks) => void;
}

/**
 * Путь до экрана: от данных или монтирования до кадра.
 *
 * Кончается кадром UI-потока, а не вызовом рендера: между ними коммит, замер
 * новых строк и вторая раскладка, и пользователь ждёт их все.
 */
export const usePaintProbe = (perf: IListPerfRecorder): IPaintProbe => {
  // Отдельно от нарисованного: следующий коммит может прийти раньше кадра и
  // стёр бы отметку, которую никто не успел прочесть.
  const pending = useSharedValue<IPaintMarks | undefined>(undefined);

  const report = useCallback(
    (at: number, { openedAt, changedAt }: IPaintMarks) => {
      if (openedAt !== undefined) perf.sample("openMs", at - openedAt);
      if (changedAt !== undefined) {
        perf.count("dataPaint");
        perf.sample("dataPaintMs", at - changedAt);
      }
    },
    [perf],
  );

  const check = useCallback(() => {
    "worklet";

    if (!pending.value) return;

    scheduleOnRN(report, Date.now(), pending.value);
    pending.value = undefined;
  }, [pending, report]);

  const mark = useCallback(
    (marks: IPaintMarks) => {
      pending.value = marks;
    },
    [pending],
  );

  return useMemo(() => ({ check, mark }), [check, mark]);
};
