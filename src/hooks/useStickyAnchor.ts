import { useCallback, useRef, useSyncExternalStore } from "react";

import type { IAnchorListStickyGeometry } from "../model";
import { useListRuntime, useListStore } from "../model";

/** Якорь прилипания, каким его видит слой копий. */
export interface IStickyAnchor {
  /** Геометрия в координатах элементов; undefined — такого индекса нет. */
  geometry: IAnchorListStickyGeometry | undefined;
  item: unknown;
  itemKey: string | undefined;
}

const isSameGeometry = (
  a: IAnchorListStickyGeometry | undefined,
  b: IAnchorListStickyGeometry | undefined,
): boolean =>
  a === b ||
  (a !== undefined &&
    b !== undefined &&
    a.position === b.position &&
    a.size === b.size &&
    a.limit === b.limit);

/**
 * Геометрия и элемент активного якоря.
 *
 * Зачем нужен: раскладка едет под тем же якорем, и слой обязан перечитать его
 * место. Сигнала у якоря своего нет — перечитывать приходится на каждую смену
 * высоты контента, то есть на каждый замер любой строки.
 *
 * Какую проблему решает: почти всегда перечитанное совпадает с прежним — на
 * прокрутке меряются строки ниже якоря. Подписка на саму высоту при этом
 * перерисовывала бы копию вместе с содержимым на каждом кадре, а новый объект
 * геометрии ещё и пересоздавал бы её worklet-ы. Здесь прежний ответ остаётся
 * той же ссылкой, и React о таком замере не узнаёт.
 */
export const useStickyAnchor = (index: number): IStickyAnchor => {
  const store = useListStore();
  const runtime = useListRuntime();
  const last = useRef<IStickyAnchor | undefined>(undefined);

  const subscribe = useCallback(
    (onChange: () => void) => {
      // Второй сигнал — о сдвиге слоя: высота контента при нём та же, а якорь
      // выше экрана переехал.
      const unsubscribes = [
        store.listen("totalSize", onChange),
        store.listen("heldShift", onChange),
      ];

      return () => unsubscribes.forEach(unsubscribe => unsubscribe());
    },
    [store],
  );

  const getSnapshot = useCallback((): IStickyAnchor => {
    const geometry = runtime.getStickyGeometry(index);
    const item = runtime.getItemAt(index);
    const itemKey = runtime.getItemKeyAt(index);
    const previous = last.current;
    const sameGeometry = isSameGeometry(previous?.geometry, geometry);

    if (
      previous !== undefined &&
      sameGeometry &&
      previous.item === item &&
      previous.itemKey === itemKey
    ) {
      return previous;
    }

    last.current = {
      // Сменился только элемент — геометрия остаётся прежней ссылкой.
      geometry: sameGeometry ? previous?.geometry : geometry,
      item,
      itemKey,
    };

    return last.current;
  }, [runtime, index]);

  return useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
};
