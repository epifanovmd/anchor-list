import { makeMutable, runOnUI } from "react-native-reanimated";

import type { IFrameSource } from "../perf";
import { addFrame, createFrameHistogram } from "../perf";

/**
 * Кадры UI-потока: прокрутка и анимации живут в нём.
 *
 * Обходом кадров, а не событиями скролла: событий нет, когда лента стоит, а
 * рывок бывает и тогда — на открытии клавиатуры, на смене высоты строки.
 */
export const createUiFrameSource = (): IFrameSource => {
  const histogram = makeMutable(createFrameHistogram());
  /** Номер запуска: остановленный обход узнаёт по нему, что он уже чужой. */
  const run = makeMutable(0);

  return {
    start: () => {
      runOnUI(() => {
        "worklet";

        const current = run.value + 1;
        let previous: number | undefined;

        const tick = (now: number) => {
          if (run.value !== current) return;

          if (previous !== undefined) {
            const { bins, overflowMs } = histogram.value;

            // Копией: по прежней ссылке JS-поток изменения не увидит.
            histogram.value = addFrame(
              { bins: bins.slice(), overflowMs },
              now - previous,
            );
          }

          previous = now;
          requestAnimationFrame(tick);
        };

        run.value = current;
        requestAnimationFrame(tick);
      })();
    },
    stop: () => {
      runOnUI(() => {
        "worklet";

        run.value += 1;
      })();
    },
    read: () => histogram.value,
  };
};
