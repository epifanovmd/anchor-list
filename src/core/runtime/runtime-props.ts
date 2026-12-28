import type { AnchorListSizeCache } from "../../model";
import type {
  AnchorListInitialScroll,
  AnchorListSnapAlign,
  IAnchorListAnchoredEndSpace,
  IAnchorListProps,
  IAnchorListStickyConfig,
  IAnchorListViewabilityPair,
} from "../../types";
import type { AnchorListResolvedInitialScroll } from "../scroll";

/** Запас отрисовки за пределами вьюпорта по умолчанию, px. */
const DEFAULT_DRAW_DISTANCE = 400;
/** Пороги подгрузки задаются в долях длины вьюпорта. */
const DEFAULT_EDGE_THRESHOLD = 0.5;
/** Порог, в пределах которого список считается прижатым к концу. */
const DEFAULT_MAINTAIN_AT_END_THRESHOLD = 0.1;
/** Длительность плавного изменения размера строк по умолчанию, мс. */
const DEFAULT_RESIZE_DURATION = 250;

/**
 * Пропы, влияющие на расчёт раскладки и поведение скролла.
 *
 * Отличаются от публичных {@link IAnchorListProps} тем, что здесь нет ничего
 * необязательного и ничего про отрисовку: значения по умолчанию уже применены,
 * а вложенные объекты развёрнуты в плоские поля. Ядру не нужно знать, что
 * `maintainVisibleContentPosition` бывает `undefined`, — ему нужны два флага.
 */
export interface IAnchorListRuntimeProps<TItem> {
  data: readonly TItem[];
  keyExtractor: (item: TItem, index: number) => string;
  getItemType?: (item: TItem, index: number) => string;
  getFixedItemSize?: (
    item: TItem,
    index: number,
    type: string,
  ) => number | undefined;
  estimatedItemSize: number;
  /** Кэш измерений, переживающий список. */
  sizeCache?: AnchorListSizeCache;
  /** Зазор между строками, px; лежит между слотами, а не в них. */
  gap: number;
  /** Зазор перед конкретной строкой; перекрывает общий. */
  getItemGap?: (item: TItem, index: number) => number;
  drawDistance: number;
  /** Имя списка в замере производительности. */
  perfLabel?: string;
  /**
   * Физических пикселей в точке (`PixelRatio.get()`): позиции строк встают на
   * сетку экрана. Читается при создании ядра.
   */
  pixelRatio?: number;
  /** Шаг, которым нативный слой сдвигает скролл, в точках; без него — точка. */
  shiftStep?: number;
  /**
   * Нативный слой зажимает смещение после каждого коммита, а не раз на кадр.
   *
   * Так делает Android; iOS видит все коммиты одной задачи разом.
   */
  clampsEachCommit?: boolean;
  recycleItems?: boolean;
  itemsAreEqual?: (prev: TItem, next: TItem, index: number) => boolean;

  /** Доли длины вьюпорта. */
  startReachedThreshold: number;
  endReachedThreshold: number;
  maintainScrollAtEndThreshold: number;
  maintainScrollAtEnd: boolean;
  maintainScrollAtEndAnimated: boolean;
  /** Что делать, когда растёт строка у конца. */
  maintainScrollAtEndGrowth: "hold" | "follow";

  /** Компенсировать вставку и удаление элементов выше вьюпорта. */
  maintainVisibleContentPositionData: boolean;
  /** Компенсировать изменение размеров уже отрисованных элементов. */
  maintainVisibleContentPositionSize: boolean;
  /** Короткий контент прижат к концу. */
  alignItemsAtEnd?: boolean;
  /** Длительность плавного изменения размера строк, мс; 0 — скачком. */
  resizeDuration?: number;
  /** Разрешён ли элемент как якорь восстановления. */
  shouldRestorePosition?: (index: number) => boolean;
  /** Стартовая позиция скролла. */
  /** Стартовая позиция; снимок `anchor` уже переведён в `key` или `end`. */
  initialScroll?: AnchorListResolvedInitialScroll;
  /** Распорка у конца, поднимающая якорный элемент к верхней кромке. */
  anchoredEndSpace?: IAnchorListAnchoredEndSpace;
  /** Наборы прилипающих элементов по кромкам. */
  sticky?: IAnchorListStickyConfig[];
  /** Притяжение скролла; undefined — снапа нет. */
  snap?: IAnchorListRuntimeSnap<TItem>;
  /** Пары «условие видимости — колбэк». */
  viewabilityPairs?: IAnchorListViewabilityPair<TItem>[];
  /** Первая раскладка завершена и начальный скролл применён. */
  onLoad?: () => void;

  onStartReached?: (info: { distanceFromStart: number }) => void;
  onEndReached?: (info: { distanceFromEnd: number }) => void;
}

/**
 * Приведение публичных пропов к виду, понятному расчётному ядру.
 *
 * Зачем нужно: единственное место, где живут значения по умолчанию и разбор
 * необязательных объектов. Ядро потом работает с плоскими полями и не проверяет
 * ничего на `undefined`.
 *
 * Отдельная забота — `shouldRestorePosition`: наружу он объявлен по элементу,
 * а якорю компенсации нужен ответ по индексу. Переходник заодно закрывает
 * случай, когда индекс уже не существует: данные могли смениться между снятием
 * якоря и проверкой.
 */
/** Снап в том виде, в каком его считает ядро. */
export interface IAnchorListRuntimeSnap<TItem> {
  to: "item" | number[] | ((item: TItem, index: number) => boolean);
  align: AnchorListSnapAlign;
  offset: number;
}

/** `snap` с умолчаниями; `snapToIndices` — его сокращение, `snap` перекрывает. */
const resolveSnap = <TItem>(
  snap: IAnchorListProps<TItem>["snap"],
  snapToIndices: IAnchorListProps<TItem>["snapToIndices"],
): IAnchorListRuntimeSnap<TItem> | undefined => {
  const to = snap?.to ?? snapToIndices;

  if (to === undefined) return undefined;

  return { to, align: snap?.align ?? "start", offset: snap?.offset ?? 0 };
};

/** Переведённые снимки: одна ссылка на один исходный объект. */
const resolvedAnchors = new WeakMap<object, AnchorListResolvedInitialScroll>();

/**
 * Снимок позиции — в цель, которую доводит ядро.
 *
 * Перевод кэшируется по исходному объекту: ядро замечает смену стартовой
 * позиции по ссылке, и новый объект на каждом рендере перезапускал бы доводку.
 */
const resolveInitialScroll = (
  target: AnchorListInitialScroll | undefined,
): AnchorListResolvedInitialScroll | undefined => {
  if (target?.type !== "anchor") return target;

  const cached = resolvedAnchors.get(target);

  if (cached) return cached;

  const { anchor, highlight } = target;
  const resolved: AnchorListResolvedInitialScroll = anchor.atEnd
    ? { type: "end" }
    : { type: "key", key: anchor.key, viewOffset: anchor.offset, highlight };

  resolvedAnchors.set(target, resolved);

  return resolved;
};

/** Длительность плавного изменения размера; 0 — выключено. */
export const resolveResizeDuration = (
  animate: IAnchorListProps<unknown>["animateItemResize"],
): number => {
  if (!animate) return 0;

  return animate === true
    ? DEFAULT_RESIZE_DURATION
    : (animate.duration ?? DEFAULT_RESIZE_DURATION);
};

export const createRuntimeProps = <TItem>(
  props: IAnchorListProps<TItem>,
): IAnchorListRuntimeProps<TItem> => {
  const {
    data,
    keyExtractor,
    getItemType,
    getFixedItemSize,
    estimatedItemSize,
    sizeCache,
    gap = 0,
    getItemGap,
    drawDistance = DEFAULT_DRAW_DISTANCE,
    perfLabel,
    recycleItems = false,
    itemsAreEqual,
    onStartReachedThreshold = DEFAULT_EDGE_THRESHOLD,
    onEndReachedThreshold = DEFAULT_EDGE_THRESHOLD,
    maintainScrollAtEndThreshold = DEFAULT_MAINTAIN_AT_END_THRESHOLD,
    maintainScrollAtEnd,
    maintainVisibleContentPosition,
    animateItemResize,
    initialScroll,
    anchoredEndSpace,
    sticky,
    snap,
    snapToIndices,
    viewabilityPairs,
    onLoad,
    onStartReached,
    onEndReached,
  } = props;

  const shouldRestorePosition =
    maintainVisibleContentPosition?.shouldRestorePosition;

  return {
    data,
    keyExtractor,
    getItemType,
    getFixedItemSize,
    estimatedItemSize,
    sizeCache,
    gap,
    getItemGap,
    drawDistance,
    perfLabel,
    recycleItems,
    itemsAreEqual,
    startReachedThreshold: onStartReachedThreshold,
    endReachedThreshold: onEndReachedThreshold,
    maintainScrollAtEndThreshold,
    maintainScrollAtEnd: !!maintainScrollAtEnd,
    maintainScrollAtEndAnimated: maintainScrollAtEnd?.animated ?? false,
    maintainScrollAtEndGrowth: maintainScrollAtEnd?.growth ?? "hold",
    maintainVisibleContentPositionData:
      maintainVisibleContentPosition?.data ?? false,
    maintainVisibleContentPositionSize:
      maintainVisibleContentPosition?.size ?? false,
    alignItemsAtEnd: props.alignItemsAtEnd ?? false,
    resizeDuration: resolveResizeDuration(animateItemResize),
    shouldRestorePosition: shouldRestorePosition
      ? (index: number) => {
          const item = data[index];

          return item === undefined
            ? false
            : (shouldRestorePosition(item, index) ?? true);
        }
      : undefined,
    initialScroll: resolveInitialScroll(initialScroll),
    anchoredEndSpace,
    // Дженерик элемента ядру не нужен: наборы прилипания разбираются по
    // индексам, а рендер копии уходит наружу как есть.
    sticky: sticky as IAnchorListStickyConfig[] | undefined,
    snap: resolveSnap(snap, snapToIndices),
    viewabilityPairs,
    onLoad,
    onStartReached,
    onEndReached,
  };
};
