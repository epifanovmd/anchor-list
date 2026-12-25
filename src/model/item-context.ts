import { createContext, useContext } from "react";
import type { SharedValue } from "react-native-reanimated";

/**
 * Ключ элемента, который контейнер рисует прямо сейчас.
 *
 * Зачем нужен: контейнер переживает смену элемента, и при `recycleItems`
 * поддерево ячейки не перемонтируется. Значит, всё, что ячейка хранит в себе,
 * обязано знать, к какому элементу оно относится, — иначе достанется
 * следующему элементу, попавшему в тот же контейнер.
 *
 * Ключ раздаётся контекстом, а не полем `renderItem`: состояние обычно живёт не
 * в корне строки, а в её глубине, и прокидывать ключ пропами пришлось бы
 * вручную через каждый слой.
 *
 * Значением идёт строка, а не объект с ней: контейнер перерисовывается и от
 * смены позиции, а новый объект на каждый такой рендер будил бы всех
 * потребителей контекста впустую.
 */
const ItemKeyContext = createContext<string | null>(null);

/** Раздаёт поддереву ячейки ключ её элемента. */
export const ListItemKeyProvider = ItemKeyContext.Provider;

/** Ключ элемента текущей ячейки; null — узел отрисован вне ячейки списка. */
export const useListItemKey = (): string | null => useContext(ItemKeyContext);

/**
 * Где контейнер положил свою строку.
 *
 * Зачем нужен: видимость строки считается на UI-потоке из её позиции и
 * размера, а те известны контейнеру, не ячейке. Контекстом, а не полем
 * `renderItem`: хук вызывают в глубине строки, и прокидывать геометрию через
 * каждый слой пришлось бы вручную.
 *
 * Значение меняется вместе с позицией — то есть на перепривязке и на
 * изменениях раскладки выше строки, но не на скролле: скролл двигает
 * `contentOffset`, а не позиции. Поэтому потребители контекста
 * перерисовываются редко, а покадровая часть живёт в worklet.
 */
export interface IAnchorListItemFrame {
  /** Позиция строки в координатах элементов. */
  position: number;
  size: number;
  /**
   * Сдвиг строки трансформом относительно её позиции: прилипший якорь в
   * режиме `container` стоит не там, где лежит. `undefined` — строка не
   * сдвигается.
   */
  shift: SharedValue<number> | undefined;
}

const ItemFrameContext = createContext<IAnchorListItemFrame | null>(null);

/** Раздаёт поддереву ячейки геометрию её строки. */
export const ListItemFrameProvider = ItemFrameContext.Provider;

/** Геометрия строки текущей ячейки; null — узел отрисован вне ячейки. */
export const useListItemFrame = (): IAnchorListItemFrame | null =>
  useContext(ItemFrameContext);

/**
 * Плавный рост строки: поправка, вставшая вместе с раскладкой, и встречный ход.
 *
 * Отдельно от геометрии: та меняется и от чужих замеров, а это — только когда
 * растёт сама строка.
 */
export interface IAnchorListItemRevealMotion {
  offset: number;
  motion: SharedValue<number>;
  /** Их сумма — ещё не открытая часть; у сжимающейся строки меньше нуля. */
  hidden: SharedValue<number>;
}

const ItemRevealContext = createContext<IAnchorListItemRevealMotion | null>(
  null,
);

/** Раздаёт поддереву ячейки ход её роста. */
export const ListItemRevealProvider = ItemRevealContext.Provider;

/** Плавный рост строки текущей ячейки; null — выключен. */
export const useListItemReveal = (): IAnchorListItemRevealMotion | null =>
  useContext(ItemRevealContext);
