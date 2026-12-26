import type { ReactElement, ReactNode } from "react";
import { createContext, createElement, useContext, useMemo } from "react";
import type { SharedValue } from "react-native-reanimated";

import type { IListPerfRecorder, IScreenNode } from "../perf";
import type { IAnchorListStickyConfig } from "../types";
import type { ListStore } from "./list-store";

/** Сдвиг скролла в пути; см. `getExpectedScroll`. */
export interface IExpectedShift {
  /** Смещение в момент просьбы. */
  from: number;
  delta: number;
}

/** Расчётное ядро, доступное дереву списка. Тип элемента здесь не важен. */
export interface IAnchorListRuntimeHandle {
  /** Элемент данных по индексу; undefined — индекс вне данных. */
  getItemAt: (index: number) => unknown;
  /** Ключ элемента по индексу; undefined — индекс вне данных. */
  getItemKeyAt: (index: number) => string | undefined;
  /** Принять замер строки по ключу. */
  setItemSize: (key: string, size: number) => void;
  /** Принять замер, только пока контейнер всё ещё рисует указанный ключ. */
  setContainerItemSize: (id: number, key: string, size: number) => void;
  /** Новая строка закоммичена — по этому считается цена строки. */
  onItemCommitted: () => void;
  /** Фиксированный размер не требует `onLayout` и повторных измерений. */
  isItemSizeFixed: (key: string) => boolean;
  /** Размер известен точно — повторный замер той же строки ничего не уточнит. */
  isItemSizeKnown: (key: string) => boolean;
  /** Точно известный размер элемента; undefined — есть только оценка. */
  getKnownItemSize: (key: string) => number | undefined;
  /** Перерабатывать нативное поддерево ячейки между элементами одного типа. */
  shouldRecycleItems: () => boolean;
  /** Геометрия якоря в координатах элементов; undefined — индекса нет. */
  getStickyGeometry: (index: number) => IAnchorListStickyGeometry | undefined;
  /** Узел компенсации отрисован; нативный слой его ещё не видел. */
  onAnchorCommitted: () => void;
  /** Нативный слой узел смонтировал. */
  onAnchorMounted: () => void;
  /** Счёт этого списка в замере производительности. */
  perf: IListPerfRecorder;
  /** Узел содержимого контейнера — замеру; возвращает функцию отписки. */
  addRowNode: (id: number, node: IScreenNode) => () => void;
}

/** Что нужно знать о якоре слою прилипших копий. */
export interface IAnchorListStickyGeometry {
  /** Позиция в координатах элементов — тех же, в которых считается прилипание. */
  position: number;
  size: number;
  /** Предел смещения; см. `getStickyLimitOf`. */
  limit: number | undefined;
}

/**
 * Геометрия списка на UI-потоке — для worklet-расчётов внутри ячеек.
 *
 * Те же значения, что список держит для расчёта кромок: у покадрового расчёта
 * должен быть один источник на всех, иначе видимость строки и расстояние до
 * кромки разойдутся на кадр.
 */
export interface IAnchorListLayoutValues {
  /** Размер вьюпорта вдоль оси скролла. */
  scrollLength: SharedValue<number>;
  /** Начало координат элементов внутри контента: шапка списка. */
  contentOrigin: SharedValue<number>;
  /** Нижний отступ списка — проп `insetEnd`; undefined, если не задан. */
  insetEnd: SharedValue<number> | undefined;
  /** Сдвиг слоя контейнеров к концу: короткий контент прижат к концу оси. */
  alignOffset: SharedValue<number>;
}

/** Всё, что список отдаёт своему дереву. */
export interface IAnchorListContextValue {
  /** Адресные сигналы: через них ядро говорит с контейнерами. */
  store: ListStore;
  /** Расчётное ядро — то немногое из него, что нужно дереву. */
  runtime: IAnchorListRuntimeHandle;
  /** Смещение скролла на UI-потоке — прилипание считается из него. */
  scrollOffset: SharedValue<number>;
  /**
   * То же смещение вместе со сдвигом, который ещё не применён нативным слоем.
   *
   * По нему считается прилипание: места строк к этому времени уже новые.
   */
  stickyScroll: SharedValue<number>;
  /** Сдвиг, о котором нативный слой уже попросили. */
  expectedShift: SharedValue<IExpectedShift>;
  /** Геометрия списка на UI-потоке; см. {@link IAnchorListLayoutValues}. */
  layout: IAnchorListLayoutValues;
  /** Наборы прилипающих элементов, объявленные списком. */
  sticky: IAnchorListStickyConfig[];
  /** Якоря, уже отрисованные слоем прилипших копий. */
  stickyPinned: IAnchorListStickyPinnedIndices;
  /**
   * Ось списка: строки идут слева направо.
   *
   * Контекстом, а не пропом: ось нужна слотам строк, замеру ячеек, обоим слоям
   * прилипания и всем распоркам — это четыре уровня вложенности, и протаскивать
   * через них значение, которое за жизнь списка не меняется, значит добавить
   * проп каждому промежуточному компоненту.
   */
  horizontal: boolean;
}

/**
 * Индекс якоря, который слой действительно нарисовал, по кромкам.
 *
 * Зачем нужен: копия внутри контента обязана прятаться не тогда, когда якорь
 * доехал до кромки, а тогда, когда его уже рисует слой. Слой узнаёт о новом
 * якоре из рендера, то есть на коммит позже, и без этой сверки на стыке
 * оставался бы кадр, где не нарисован ни один из двух.
 */
export interface IAnchorListStickyPinnedIndices {
  start: SharedValue<number>;
  end: SharedValue<number>;
  /**
   * Копия в слое видна прямо сейчас.
   *
   * Строка прячет своё только по этому признаку: реши оба сами — и на
   * расхождении в долю пикселя или в кадр не нарисовал бы никто.
   */
  startVisible: SharedValue<boolean>;
  endVisible: SharedValue<boolean>;
  /** Незаконченный плавный ход строки-якоря, по кромкам. */
  startMotion: SharedValue<IAnchorListStickyMotion>;
  endMotion: SharedValue<IAnchorListStickyMotion>;
}

/** Насколько нарисованная строка-якорь расходится со своей раскладкой. */
export interface IAnchorListStickyMotion {
  /** Сколько ей осталось до своего места. */
  shift: number;
  /** Ещё не открытая часть у её конца. */
  hidden: number;
}

/** Часть контекста, неизменная всю жизнь списка. */
type StableContextValue = Omit<IAnchorListContextValue, "sticky">;

const ListContext = createContext<StableContextValue | null>(null);

/**
 * Наборы прилипания — отдельным контекстом.
 *
 * Зачем: индексы якорей приложение считает из данных, и новый набор приходит с
 * каждой их сменой. Лежи он вместе с остальным, каждое новое сообщение и каждое
 * дописанное слово перерисовывало бы все смонтированные ячейки — контекст
 * обходит `memo`, — хотя нужен набор одним прилипающим.
 */
const ListStickyContext = createContext<IAnchorListStickyConfig[] | null>(null);

/** Раздаёт дереву стор, ядро и общие shared values списка. */
export const ListContextProvider = ({
  value,
  children,
}: {
  value: IAnchorListContextValue;
  children?: ReactNode;
}): ReactElement => {
  const {
    store,
    runtime,
    scrollOffset,
    stickyScroll,
    expectedShift,
    layout,
    sticky,
    stickyPinned,
    horizontal,
  } = value;
  const stable = useMemo(
    () => ({
      store,
      runtime,
      scrollOffset,
      stickyScroll,
      expectedShift,
      layout,
      stickyPinned,
      horizontal,
    }),
    [
      store,
      runtime,
      scrollOffset,
      stickyScroll,
      expectedShift,
      layout,
      stickyPinned,
      horizontal,
    ],
  );

  return createElement(
    ListContext.Provider,
    { value: stable },
    createElement(ListStickyContext.Provider, { value: sticky }, children),
  );
};

const useListContext = (): StableContextValue => {
  const value = useContext(ListContext);

  if (!value) {
    throw new Error("useListContext: компонент отрисован вне списка");
  }

  return value;
};

/** Стор сигналов текущего списка. */
export const useListStore = (): ListStore => useListContext().store;

/** Расчётное ядро текущего списка. */
export const useListRuntime = (): IAnchorListRuntimeHandle =>
  useListContext().runtime;

/** Смещение скролла на UI-потоке. */
export const useListScrollOffset = (): SharedValue<number> =>
  useListContext().scrollOffset;

/** Смещение для прилипания: вместе со сдвигом, который ещё в пути. */
export const useListStickyScroll = (): SharedValue<number> =>
  useListContext().stickyScroll;

/** Сдвиг, о котором просят нативный слой. */
export const useListExpectedShift = (): SharedValue<IExpectedShift> =>
  useListContext().expectedShift;

/** Геометрия списка на UI-потоке. */
export const useListLayoutValues = (): IAnchorListLayoutValues =>
  useListContext().layout;

/** Наборы прилипающих элементов, объявленные списком. */
export const useListSticky = (): IAnchorListStickyConfig[] => {
  const value = useContext(ListStickyContext);

  if (!value) {
    throw new Error("useListSticky: компонент отрисован вне списка");
  }

  return value;
};

/** Якоря, уже отрисованные слоем прилипших копий; см. {@link IAnchorListStickyPinnedIndices}. */
export const useListStickyPinned = (): IAnchorListStickyPinnedIndices =>
  useListContext().stickyPinned;

/** Ось списка: строки идут слева направо, а не сверху вниз. */
export const useListHorizontal = (): boolean => useListContext().horizontal;
