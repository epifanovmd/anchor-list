import { useLayoutEffect } from "react";
import { runOnUI } from "react-native-reanimated";
import { scheduleOnRN } from "react-native-worklets";

/**
 * Когда узел, отрисованный React, появился в нативном слое.
 *
 * Зачем: коммит в JS — ещё не монтирование. Нативный слой берёт накопленное
 * одной транзакцией, и всё, что изменилось до неё, для него не менялось никогда.
 *
 * Как узнаёт: монтирование стоит в очереди главного потока с конца задачи,
 * сделавшей коммит. Кадр JS — чтобы задача кончилась, кадр UI-потока — чтобы
 * главный поток прошёл через свою очередь.
 *
 * @param identity сменилась — узел новый, и ждать надо заново.
 */
export const useNativeMount = (
  identity: unknown,
  onCommit: () => void,
  onMount: () => void,
): void => {
  useLayoutEffect(() => {
    let isActual = true;
    const report = () => {
      if (isActual) onMount();
    };

    onCommit();

    const frame = requestAnimationFrame(() => {
      runOnUI(() => {
        "worklet";

        requestAnimationFrame(() => {
          scheduleOnRN(report);
        });
      })();
    });

    return () => {
      isActual = false;
      cancelAnimationFrame(frame);
    };
  }, [identity, onCommit, onMount]);
};
