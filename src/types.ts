import type { ComponentType, ReactElement, ReactNode } from "react";
import type {
  LayoutChangeEvent,
  NativeScrollEvent,
  ScrollViewProps,
  StyleProp,
  ViewStyle,
} from "react-native";
import type Animated from "react-native-reanimated";
import type { AnimatedRef, SharedValue } from "react-native-reanimated";

import type { AnchorListSizeCache, AnchorListState } from "./model";

/** Элемент, отданный в `renderItem`. */
export interface IAnchorListRenderItemProps<TItem> {
  item: TItem;
  /** Индекс в текущих данных: после подгрузки сверху он у элемента другой. */
  index: number;
  /**
   * Ключ элемента из `keyExtractor`. Им адресуется всё, что переживает
   * переработку контейнера: размеры, якоря и состояние ячейки во внешнем сторе.
   */
  itemKey: string;
  /** Тип контейнера, вернувшийся из `getItemType`. */
  type: string;
  /** Значение пропа `extraData` — им ячейку перерисовывают извне. */
  extraData: unknown;
  /**
   * Смещение прилипания для якорей в режиме `offset`; у остальных строк — 0.
   * Живёт на UI-потоке, применять через `useAnimatedStyle`.
   */
  stickyOffset?: SharedValue<number>;
  /**
   * Прилипшую копию рисует слой поверх списка: узел, к которому применяется
   * {@link stickyOffset}, нужно спрятать, оставив на месте для касаний.
   */
  stickyPinned?: SharedValue<boolean>;
}

/** Размер вьюпорта списка, px. */
export interface IAnchorListScrollSize {
  width: number;
  height: number;
}

/** Где во вьюпорте встаёт строка-точка снапа. */
export type AnchorListSnapAlign = "start" | "center" | "end";

/**
 * Притяжение скролла к строкам.
 *
 * Снап делает нативный `ScrollView` — в инерции, с физикой платформы, — а
 * список переводит строки в его точки и пересчитывает их, когда строки
 * измеряются. Точки обновляются, пока список стоит и в начале жеста: нативный
 * слой читает их, только когда палец отпускает экран.
 */
export interface IAnchorListSnap<TItem> {
  /**
   * Какие строки — точки: `"item"` — каждая, массив индексов или условие по
   * элементу.
   */
  to: "item" | number[] | ((item: TItem, index: number) => boolean);
  /** Где во вьюпорте встаёт строка; по умолчанию `"start"`. */
  align?: AnchorListSnapAlign;
  /** Сдвиг точки к началу, px: под навбар поверх списка и т. п. */
  offset?: number;
  /** Не дальше одной точки за бросок — постраничное листание. */
  oneAtATime?: boolean;
  /**
   * Начало контента — тоже точка; по умолчанию `true`. `false` — между началом и
   * первой точкой скролл свободный: например, над шапкой.
   */
  snapToStart?: boolean;
  /**
   * Конец контента — тоже точка; по умолчанию `true`. `false` — между последней
   * точкой и концом скролл свободный: например, у подвала.
   */
  snapToEnd?: boolean;
}

/** Кромка, к которой прилипает якорь. */
export type AnchorListStickyEdge = "start" | "end";

/**
 * Набор прилипающих элементов на одной кромке.
 *
 * `offset` — динамический отступ от кромки (навбар сверху, панель ввода и
 * клавиатура снизу), поэтому это shared value, а не число.
 */
export interface IAnchorListStickyConfig<TItem = unknown> {
  /** Кромка, у которой останавливаются якоря этого набора. */
  edge: AnchorListStickyEdge;
  /** Индексы якорей, по возрастанию. */
  indices: number[];
  /** Отступ от кромки: навбар сверху, панель ввода и клавиатура снизу. */
  offset?: SharedValue<number>;
  /**
   * Что именно прилипает.
   *
   * `container` — вся строка целиком (заголовки, разделители дат).
   * `offset` — строка остаётся на месте, а смещение приходит в `renderItem`
   * как shared value: ячейка применяет его к нужному узлу. Так прилипает
   * аватар группы, не утаскивая за собой сообщение.
   */
  mode?: "container" | "offset";
  /**
   * Высота прилипающего объекта в режиме `offset` — например аватара, а не
   * всей строки. От неё зависит, докуда объект поднимается: его верх не должен
   * выходить за начало своей группы. По умолчанию — высота строки.
   */
  size?: number;
  /**
   * Индекс первой строки группы для каждого якоря — параллельно `indices`.
   *
   * Задаёт границу, выше которой объект не поднимается. Без него границей
   * считается строка сразу за предыдущим якорем, а между якорями могут лежать
   * разделители и чужие сообщения — тогда аватар уезжает за пределы своей
   * группы.
   */
  groupStarts?: number[];
  /**
   * Сдвиг верхней границы группы вниз, px.
   *
   * Нужен, когда зазор между строками создаётся отступом внутри них: габариты
   * строки тогда выше видимого содержимого, и без поправки объект поднимается
   * в этот зазор.
   */
  limitInset?: number;
  /**
   * Прилипшая копия якоря для слоя поверх списка.
   *
   * Пока якорь стоит у кромки, его экранная позиция постоянна — и рисует его
   * отдельный слой, которому не нужен покадровый трансформ. Внутри контента
   * якорь в этот момент прячется, оставаясь на месте для касаний.
   *
   * В режиме `container` по умолчанию берётся `renderItem`: прилипшая копия —
   * это сама строка. В режиме `offset` копию обязан задать вызывающий: у
   * кромки стоит не строка, а объект внутри неё — аватар группы.
   */
  renderOverlay?: (item: TItem, index: number) => ReactNode;
}

/** Удержание позиции при изменениях выше вьюпорта. */
export interface IAnchorListMaintainVisibleContentPosition<TItem> {
  /** Компенсировать вставку и удаление элементов. */
  data?: boolean;
  /** Компенсировать изменение размеров уже отрисованных элементов. */
  size?: boolean;
  /** Выбор якоря восстановления; по умолчанию — первый видимый элемент. */
  shouldRestorePosition?: (item: TItem, index: number) => boolean;
}

/** Настройки плавного изменения размера строк. */
export interface IAnchorListItemResizeAnimation {
  /** Длительность, мс; по умолчанию 250. */
  duration?: number;
}

/** Автоприлипание к концу списка при добавлении элементов. */
export interface IAnchorListMaintainScrollAtEnd {
  /** Прилипать только если пользователь уже у конца. */
  onlyWhenAtEnd?: boolean;
  /** Доводить позицию анимацией, а не мгновенно. */
  animated?: boolean;
  /**
   * Что делать, когда у конца растёт уже показанная строка.
   *
   * `hold` (по умолчанию) — низ строки стоит на месте, лента раздвигается вверх
   * сразу на весь рост: так видна правка сообщения. `follow` — рост ничего не
   * толкает, а лента едет за концом сама, ровно и без остановок: так печатается
   * ответ, приходящий частями. Работает вместе с `animated`.
   */
  growth?: "hold" | "follow";
}

/**
 * Распорка у конца списка, растущая до якоря.
 *
 * Резервирует место под последним элементом ровно настолько, чтобы якорный
 * элемент мог подняться к верхней кромке вьюпорта, — так работает переход к
 * цитируемому сообщению у самого конца переписки. В отступ конца распорка
 * входит, а в расстояние до кромки для порогов подгрузки — нет.
 */
export interface IAnchorListAnchoredEndSpace {
  /** Элемент, который должен доставать до верхней кромки. */
  anchorIndex: number;
  /** Дополнительный отступ над якорем. */
  anchorOffset?: number;
  /** Верхняя граница размера распорки. */
  maxSize?: number;
  /** Текущий размер распорки; меняется вместе с раскладкой. */
  onSizeChanged?: (size: number) => void;
}

/** Подсветка строки после перехода к ней; см. {@link IAnchorListRef.scrollToKey}. */
export interface IAnchorListHighlightOptions {
  /**
   * Сколько держать подсветку после появления, мс.
   *
   * @default 1200
   */
  duration?: number;
  /**
   * Плавность появления и угасания, мс.
   *
   * @default 200
   */
  fade?: number;
}

/**
 * Просьба подсветить строку: `true` — с длительностями по умолчанию.
 *
 * Как подсветка выглядит, решает сама строка через
 * `useAnchorListItemHighlight`: список отдаёт ей момент и длительности, а не
 * стиль.
 */
export type AnchorListHighlight = boolean | IAnchorListHighlightOptions;

/**
 * Стартовая позиция скролла.
 *
 * `key` — то же, что `index`, но строка адресуется ключом: снимок позиции
 * ({@link IAnchorListRef.getScrollAnchor}) переживает подгрузку истории и
 * перезагрузку данных, а индекс — нет. Если ключа в данных нет, список
 * открывается как без стартовой позиции; пока данные пусты, он ждёт их.
 */
export type AnchorListInitialScroll =
  | { type: "end" }
  | { type: "offset"; offset: number }
  | {
      type: "index";
      index: number;
      viewPosition?: number;
      viewOffset?: number;
      /** Подсветить строку, когда список показан. */
      highlight?: AnchorListHighlight;
    }
  | {
      type: "key";
      key: string;
      viewPosition?: number;
      viewOffset?: number;
      /** Подсветить строку, когда список показан. */
      highlight?: AnchorListHighlight;
    }
  | {
      /**
       * Снимок {@link IAnchorListRef.getScrollAnchor} как есть: та же строка
       * тем же куском, а снятый у конца — конец.
       */
      type: "anchor";
      anchor: IAnchorListScrollAnchor;
      /** Подсветить строку, когда список показан; у конца не действует. */
      highlight?: AnchorListHighlight;
    };

/**
 * Снимок позиции: строка у начальной кромки и её смещение относительно кромки.
 *
 * Отрицательное смещение означает, что строка уходит за кромку. Снимок
 * передаётся обратно как есть — `initialScroll: { type: "anchor", anchor }`, —
 * и список откроется ровно тем же куском той же строки, а снятый у конца —
 * у конца.
 */
export interface IAnchorListScrollAnchor {
  /** Ключ строки, пересекающей начальную кромку вьюпорта. */
  key: string;
  /** Смещение начала строки от кромки, px; отрицательное — уходит за неё. */
  offset: number;
  /**
   * Список стоял у конца — в пределах `maintainScrollAtEndThreshold`.
   *
   * Конец — не строка, а состояние: к следующему открытию там появляются новые
   * элементы, и сохранённая строка уже не последняя. Такой снимок открывает
   * список у конца, а не на строке.
   */
  atEnd: boolean;
}

/**
 * Порог видимости элемента.
 *
 * Задаётся одним из двух способов: долей самого элемента
 * ({@link IAnchorListViewabilityConfig.itemVisiblePercentThreshold}) или долей
 * вьюпорта ({@link IAnchorListViewabilityConfig.viewAreaCoveragePercentThreshold}).
 */
export interface IAnchorListViewabilityConfig {
  /** Имя набора: с ним приходят события, если наборов несколько. */
  id?: string;
  /** Доля видимой части элемента, при которой он считается видимым. */
  itemVisiblePercentThreshold?: number;
  /** Доля вьюпорта, занятая элементом. */
  viewAreaCoveragePercentThreshold?: number;
  /** Сколько элемент должен пробыть видимым, мс. */
  minimumViewTime?: number;
}

/** Элемент в событии видимости. */
export interface IAnchorListViewToken<TItem> {
  item: TItem;
  key: string;
  index: number;
  /** Проходит ли элемент порог прямо сейчас. */
  isViewable: boolean;
}

/** Состав события видимости. */
export interface IAnchorListViewabilityCallbackInfo<TItem> {
  /** Все элементы, проходящие порог сейчас. */
  viewableItems: IAnchorListViewToken<TItem>[];
  /** Только те, у кого видимость изменилась с прошлого события. */
  changed: IAnchorListViewToken<TItem>[];
}

/**
 * Порог и его обработчик.
 *
 * Наборов может быть несколько: аналитике и автовоспроизведению нужны разные
 * пороги на одном и том же списке.
 */
export interface IAnchorListViewabilityPair<TItem> {
  config: IAnchorListViewabilityConfig;
  onViewableItemsChanged: (
    info: IAnchorListViewabilityCallbackInfo<TItem>,
  ) => void;
}

/**
 * Worklet-обработчики фаз скролла вызывающего.
 *
 * Получают нативное событие каждым кадром и как есть — с резинкой за кромкой,
 * без шага и зажима, — после того как список записал своё. Нужны тем, кому
 * мало `sharedValues`: телеметрии экрана, pull-to-refresh, синхронизации баров.
 * Каждый обработчик обязан быть worklet-ом.
 */
export interface IAnchorListScrollHandlers {
  onScroll?: (event: NativeScrollEvent) => void;
  onBeginDrag?: (event: NativeScrollEvent) => void;
  onEndDrag?: (event: NativeScrollEvent) => void;
  onMomentumBegin?: (event: NativeScrollEvent) => void;
  onMomentumEnd?: (event: NativeScrollEvent) => void;
}

/**
 * Shared values, которые список публикует наружу для worklet-логики.
 *
 * Всё, что список знает о своём состоянии, доступно на UI-потоке: заполните
 * только те поля, которые нужны, — остальные не стоят ничего. Не публикуются
 * лишь внутренности собственной механики (компенсация позиции, число
 * контейнеров, сигналы отдельных контейнеров): опираться на них снаружи нельзя.
 *
 * Обновляются поля с разной частотой, и это важно для анимаций. Смещение, фазы
 * жеста, расстояния до кромок и флаги кромок считаются прямо на UI-потоке и
 * приходят каждым кадром — на них можно строить непрерывное движение. Размеры и
 * распорки меняются на раскладке. А видимый диапазон, активные якоря и скорость
 * приходят из расчёта в JS, который идёт шагами по `scrollThrottleDistance`, — они
 * ступенчаты, и плавного движения из них не выйдет.
 */
export interface IAnchorListSharedValues {
  /** Смещение скролла в координатах контента. */
  scrollOffset?: SharedValue<number>;

  /** Палец на экране: позицией управляет жест. */
  isDragging?: SharedValue<boolean>;
  /**
   * Идёт инерция после броска.
   *
   * «Список движется» — это `isDragging || isMomentum`. Отдельного признака
   * нет намеренно: программный скролл не порождает ни того, ни другого, и
   * склеенный флаг врал бы про него молча.
   */
  isMomentum?: SharedValue<boolean>;
  /** Скорость скролла, px/мс: положительная — к концу списка. */
  velocity?: SharedValue<number>;

  /** Суммарная высота элементов, без шапки, подвала и распорок. */
  totalSize?: SharedValue<number>;
  /** Полная высота контента: элементы плюс шапка, подвал и распорки. */
  contentSize?: SharedValue<number>;
  /** Граница скролла; вместе со смещением даёт прогресс прокрутки. */
  maxScroll?: SharedValue<number>;
  /** Размер вьюпорта вдоль оси скролла. */
  scrollLength?: SharedValue<number>;
  /** Размер вьюпорта целиком. */
  scrollSize?: SharedValue<IAnchorListScrollSize>;
  /** Размер шапки вдоль оси, вместе с зазором до строк (`headerGap`). */
  headerSize?: SharedValue<number>;
  /**
   * Начало строк в координатах контента: отступ контейнера контента плюс
   * шапка.
   */
  contentOrigin?: SharedValue<number>;
  /** Размер подвала вдоль оси, вместе с зазором от строк (`footerGap`). */
  footerSize?: SharedValue<number>;
  /** Распорка у конца, поднимающая якорный элемент к верхней кромке. */
  anchoredEndSpaceSize?: SharedValue<number>;

  /** Список отрисовал стартовый кадр и применил начальный скролл. */
  readyToRender?: SharedValue<boolean>;

  /** Скролл упёрся в начало контента. */
  isAtStart?: SharedValue<boolean>;
  /** Скролл упёрся в конец контента. */
  isAtEnd?: SharedValue<boolean>;
  /** Начало в пределах порога подгрузки. */
  isNearStart?: SharedValue<boolean>;
  /** Конец в пределах порога подгрузки. */
  isNearEnd?: SharedValue<boolean>;
  /**
   * Конец в пределах порога автоприлипания.
   *
   * Порог здесь свой, отдельный от подгрузки: «у низа» для кнопки возврата и
   * «пора подгружать» — разные расстояния.
   */
  isWithinMaintainScrollAtEndThreshold?: SharedValue<boolean>;
  /** Расстояние до начала контента — для плавных эффектов, а не флагов. */
  distanceFromStart?: SharedValue<number>;
  /** Расстояние до конца контента, без учёта отступа конца. */
  distanceFromEnd?: SharedValue<number>;

  /** Первый элемент, пересёкший вьюпорт; -1 — видимых нет. */
  firstVisibleIndex?: SharedValue<number>;
  /** Последний элемент, пересёкший вьюпорт; -1 — видимых нет. */
  lastVisibleIndex?: SharedValue<number>;

  /** Индекс активного якоря начальной кромки, -1 если якорей нет. */
  activeStickyStartIndex?: SharedValue<number>;
  /** Индекс активного якоря конечной кромки, -1 если якорей нет. */
  activeStickyEndIndex?: SharedValue<number>;
}

/**
 * Императивный интерфейс списка.
 *
 * Всё, что нельзя выразить пропами: разовый скролл и вопросы о текущей
 * геометрии. Позиции и размеры отдаются в координатах контента — тех же, в
 * которых работает `contentOffset` нативного скролла.
 */
export interface IAnchorListRef {
  /**
   * Скролл к элементу по индексу.
   *
   * `viewPosition` — куда прижать элемент в видимой части, над `insetEnd`:
   * 0 к началу, 1 к концу, 0.5 по центру. `viewOffset` — поправка в пикселях поверх этого.
   */
  scrollToIndex: (params: {
    index: number;
    animated?: boolean;
    viewPosition?: number;
    viewOffset?: number;
    /**
     * Подсветить строку, когда она окажется на экране.
     *
     * Подсветка ждёт появления строки, а не момента вызова: на анимированном
     * переезде она иначе угасла бы раньше, чем строка доехала. Как она
     * выглядит, решает строка — `useAnchorListItemHighlight`.
     */
    highlight?: AnchorListHighlight;
  }) => void;
  /**
   * Скролл к элементу по ключу.
   *
   * Ключ переживает вставки и удаления, а индекс — нет: после подгрузки сверху
   * тот же элемент лежит на другом индексе.
   *
   * @returns false, если элемента с таким ключом в данных нет.
   */
  scrollToKey: (params: {
    key: string;
    animated?: boolean;
    viewPosition?: number;
    viewOffset?: number;
    /** Подсветить строку, когда она окажется на экране; см. `scrollToIndex`. */
    highlight?: AnchorListHighlight;
  }) => boolean;
  /**
   * Подсветить строку без перехода к ней.
   *
   * Строка на экране загорается сразу, за кадром — когда доедет. Так
   * отмечают ответ на своё сообщение, если он уже в кадре, или строку, к
   * которой перешли своими средствами.
   *
   * @returns false, если элемента с таким ключом в данных нет.
   */
  highlightKey: (key: string, options?: IAnchorListHighlightOptions) => boolean;
  /** Погасить горящую подсветку и забыть ожидающую. */
  clearHighlight: () => void;
  scrollToOffset: (params: { offset: number; animated?: boolean }) => void;
  /** Скролл к концу контента — вместе с подвалом и распорками. */
  scrollToEnd: (params?: { animated?: boolean }) => void;
  /** Позиция элемента в координатах контента; undefined — индекс вне данных. */
  getPositionAtIndex: (index: number) => number | undefined;
  /** Размер элемента; до измерения — оценка, а не факт. */
  getSizeAtIndex: (index: number) => number | undefined;
  /** Позиция элемента по ключу; undefined — ключа нет в данных. */
  getPositionByKey: (key: string) => number | undefined;
  /** Индекс элемента по ключу; undefined — ключа нет в данных. */
  getIndexByKey: (key: string) => number | undefined;
  /**
   * Снимок позиции для восстановления: строка у начальной кромки и её смещение.
   *
   * Снимается по последнему обработанному событию скролла, поэтому брать его
   * стоит, когда список стоит: в `onScrollEndDrag`, по смене видимого
   * диапазона или при уходе с экрана. `undefined` — видимых строк нет.
   */
  getScrollAnchor: () => IAnchorListScrollAnchor | undefined;
  /** Текущий видимый диапазон и его буферизованные границы. */
  getVisibleRange: () => {
    start: number;
    end: number;
    startBuffered: number;
    endBuffered: number;
  };
  /** Смещение скролла в координатах контента. */
  getScrollOffset: () => number;
  /** Полная высота контента: элементы плюс шапка, подвал и распорки. */
  getContentSize: () => number;
  /** Размер вьюпорта вдоль оси скролла. */
  getScrollLength: () => number;
  /** Скорость скролла, px/мс: положительная — к концу списка. */
  getVelocity: () => number;
}

/**
 * Пропы `ScrollView`, которыми распоряжается сам список.
 *
 * Одни он выставляет сам или заменяет своими (`style`, `onScroll`,
 * `snapToOffsets`, индикаторы, `bounces`); другие сдвигают систему координат,
 * в которой он считает раскладку (`contentInset`, `contentOffset`, авто-инсеты);
 * третьи включают вторую механику поверх его собственной (`stickyHeaderIndices`,
 * `refreshControl`, `removeClippedSubviews`, зум, `pagingEnabled`).
 */
export type AnchorListManagedScrollViewProp =
  | "children"
  | "horizontal"
  | "style"
  | "contentContainerStyle"
  | "onLayout"
  | "onContentSizeChange"
  | "onScroll"
  | "onScrollBeginDrag"
  | "onScrollEndDrag"
  | "onMomentumScrollBegin"
  | "onMomentumScrollEnd"
  | "scrollEventThrottle"
  | "maintainVisibleContentPosition"
  | "snapToOffsets"
  | "snapToInterval"
  | "snapToAlignment"
  | "snapToStart"
  | "snapToEnd"
  | "disableIntervalMomentum"
  | "pagingEnabled"
  | "decelerationRate"
  | "bounces"
  | "keyboardShouldPersistTaps"
  | "showsVerticalScrollIndicator"
  | "showsHorizontalScrollIndicator"
  | "automaticallyAdjustsScrollIndicatorInsets"
  | "scrollIndicatorInsets"
  | "contentOffset"
  | "contentInset"
  | "contentInsetAdjustmentBehavior"
  | "automaticallyAdjustContentInsets"
  | "automaticallyAdjustKeyboardInsets"
  | "stickyHeaderIndices"
  | "stickyHeaderHiddenOnScroll"
  | "StickyHeaderComponent"
  | "invertStickyHeaders"
  | "refreshControl"
  | "removeClippedSubviews"
  | "zoomScale"
  | "minimumZoomScale"
  | "maximumZoomScale"
  | "bouncesZoom"
  | "centerContent";

/**
 * Пропы `ScrollView`, которые список передаёт внутреннему `ScrollView` как есть:
 * `scrollEnabled`, `nestedScrollEnabled`, `scrollsToTop`, `overScrollMode`,
 * `keyboardDismissMode`, `testID`, доступность и прочие.
 */
export type AnchorListScrollViewProps = Omit<
  ScrollViewProps,
  AnchorListManagedScrollViewProp
>;

/**
 * Пропы списка.
 *
 * Обязательны только данные, отрисовка строки, ключ и стартовая оценка размера
 * — всё остальное включает отдельные механики: удержание позиции, прилипание,
 * пороги подгрузки, состояние наружу.
 *
 * Ключ обязан переживать смену данных: по нему список узнаёт элемент после
 * подгрузки и вставки, на нём держатся измеренные размеры, переработка
 * контейнеров и удержание видимой позиции.
 */
export interface IAnchorListOwnProps<TItem> {
  data: readonly TItem[];
  renderItem: (props: IAnchorListRenderItemProps<TItem>) => ReactNode;
  /** Постоянный ключ элемента; от индекса зависеть не должен. */
  keyExtractor: (item: TItem, index: number) => string;

  /**
   * Тип контейнера для переиспользования: контейнер того же типа уже держит
   * нужное поддерево, поэтому React меняет пропы вместо перемонтирования.
   */
  getItemType?: (item: TItem, index: number) => string;
  /** Известный размер элемента — измерение пропускается. */
  getFixedItemSize?: (
    item: TItem,
    index: number,
    type: string,
  ) => number | undefined;
  /** Стартовая оценка размера до первого измерения. */
  estimatedItemSize: number;
  /**
   * Кэш измеренных размеров, переживающий размонтирование списка.
   *
   * Создаётся `createAnchorListSizeCache()` вне компонента — на экран или на
   * данные — и отдаётся каждому списку над теми же ключами. Строки, измеренные
   * в прошлой жизни списка, известны с первого кадра: список показывается
   * сразу, а стартовая позиция не доводится по оценкам. Задаётся при
   * монтировании; смена кэша у живого списка не применяется.
   */
  sizeCache?: AnchorListSizeCache;
  /**
   * Зазор между строками, px.
   *
   * Лежит **между** слотами, а не внутри них — как `gap` во flexbox: перед
   * первой строкой и после последней его нет. Строка для списка — это ровно
   * то, что вернул `renderItem`: размер, видимость, прилипание и подсветка
   * считаются по ней, а не по ней плюс отступ. Зазор в `margin` корня строки
   * так не работает: измеряется узел, а не его внешние отступы.
   *
   * @default 0
   */
  gap?: number;
  /**
   * Зазор перед конкретной строкой, px; перекрывает `gap`.
   *
   * Для переписки: между сообщениями одного автора 4, между группами 12.
   * Зазор — свойство пары соседей, поэтому считается заново при каждой смене
   * данных; у первой строки не применяется.
   */
  getItemGap?: (item: TItem, index: number) => number;
  /**
   * Зазор между шапкой и первой строкой, px; по умолчанию — `gap`.
   *
   * Шапка — такой же сосед строк, как строки друг другу, поэтому зазор по
   * умолчанию тот же, что между строками (как у `gap` во flexbox). Кладётся
   * только когда есть и шапка, и строки: над заглушкой пустого списка его нет.
   * Входит в замер шапки — `headerSize`.
   */
  headerGap?: number;
  /**
   * Зазор между последней строкой и подвалом, px; по умолчанию — `gap`.
   *
   * Как {@link IAnchorListProps.headerGap}: только когда есть и строки, и
   * подвал; входит в замер подвала — `footerSize`.
   */
  footerGap?: number;
  /** Переиспользовать смонтированные контейнеры вместо перемонтирования. */
  recycleItems?: boolean;
  /**
   * Сравнение элементов для пропуска повторного рендера ячейки.
   *
   * По умолчанию элементы сравниваются по ссылке: новый объект с теми же
   * полями перерисует строку.
   */
  itemsAreEqual?: (prev: TItem, next: TItem, index: number) => boolean;
  /** Значение, доходящее до каждой ячейки: им перерисовывают строки извне. */
  extraData?: unknown;

  /**
   * Ось списка: строки идут слева направо, а не сверху вниз.
   *
   * Механики от оси не зависят. Диапазон отрисовки, позиции, компенсация
   * видимой позиции, пороги подгрузки и прилипание считаются вдоль одной оси —
   * какой именно, расчёт не знает. Ось меняет только слой отрисовки: размер
   * строки список берёт из её ширины, а не высоты, а кромки `start` и `end`
   * оказываются левой и правой вместо верхней и нижней.
   *
   * Строка получает высоту вьюпорта и собственную ширину — зеркально тому, что
   * происходит в вертикальном списке. Ширину строке задаёт её содержимое или
   * `getFixedItemSize`.
   *
   * **RTL не поддерживается.** Под ним нативный слой отсчитывает смещение от
   * правой кромки, а нативное удержание позиции на Android этого не учитывает:
   * компенсация уезжает в противоположную сторону. В DEV список предупреждает
   * об этом один раз при монтировании.
   *
   * @default false
   */
  horizontal?: boolean;

  /**
   * Запас отрисовки за пределами вьюпорта, px.
   *
   * Строки этого запаса смонтированы и измерены заранее, к моменту, когда до
   * них доходит скролл. По ходу движения запас дополнительно растёт со
   * скоростью — этим список распоряжается сам.
   */
  drawDistance?: number;
  /**
   * Имя списка в отчёте замера производительности.
   *
   * Нужно, когда списков на экране несколько: их числа считаются порознь, и без
   * имени это «список» и «список 2».
   */
  perfLabel?: string;

  /**
   * Через сколько пикселей прокрутки список пересчитывает видимые строки.
   *
   * В пикселях, не в миллисекундах: порог по пути, а не по времени. Нативный
   * `scrollEventThrottle` решает, как часто приходят события; этот проп — через
   * сколько из них список берётся за пересчёт.
   *
   * Следствие: значения в `state` обновляются такими же шагами. На
   * `sharedValues` не влияет — они считаются на UI-потоке каждым кадром. У
   * кромок контента шаг не применяется при любом значении.
   *
   * @default 24
   */
  scrollThrottleDistance?: number;

  ListHeaderComponent?: ComponentType<any> | ReactElement | null;
  ListFooterComponent?: ComponentType<any> | ReactElement | null;
  /**
   * Показывается вместо элементов, когда данные пусты.
   *
   * Обёртка заглушки забирает всё свободное место вдоль оси, а контент на это
   * время растягивается на вьюпорт: `flex: 1` и `justifyContent: "center"` в
   * корне заглушки ставят её по центру. Подвал при этом уходит к концу
   * вьюпорта.
   */
  ListEmptyComponent?: ComponentType<any> | ReactElement | null;
  /**
   * Рисуется внутри ячейки, следом за содержимым строки, и входит в её размер.
   *
   * Место задаёт ось: под строкой в вертикальном списке, справа от неё в
   * горизонтальном.
   */
  ItemSeparatorComponent?: ComponentType<any> | null;

  /** Прижать контент к концу, когда он короче вьюпорта. */
  alignItemsAtEnd?: boolean;
  anchoredEndSpace?: IAnchorListAnchoredEndSpace;
  /** Удержание видимой позиции при изменениях выше вьюпорта. */
  maintainVisibleContentPosition?: IAnchorListMaintainVisibleContentPosition<TItem>;
  /**
   * Плавно менять размер строк: раскрытие, правка, ответ, растущий по частям.
   *
   * Раскладка сразу итоговая, анимируется только картинка — на UI-потоке.
   * Включать и выключать на ходу не стоит: ячейки перемонтируются.
   */
  animateItemResize?: boolean | IAnchorListItemResizeAnimation;
  /** Автоприлипание к концу при добавлении элементов. */
  maintainScrollAtEnd?: IAnchorListMaintainScrollAtEnd;
  /** Порог «у конца» для `maintainScrollAtEnd`, в долях вьюпорта; по умолчанию 0,1. */
  maintainScrollAtEndThreshold?: number;
  /**
   * Позиция, с которой список открывается.
   *
   * До неё список не показан: иначе виден кадр, отрисованный по оценочным
   * размерам, и доводка позиции на глазах у пользователя.
   */
  initialScroll?: AnchorListInitialScroll;

  /** Наборы прилипающих элементов; на каждой кромке не более одного. */
  sticky?: IAnchorListStickyConfig<TItem>[];
  /** Притяжение скролла к строкам. См. {@link IAnchorListSnap}. */
  snap?: IAnchorListSnap<TItem>;
  /** Сокращение для `snap={{ to: snapToIndices }}`; `snap` его перекрывает. */
  snapToIndices?: number[];

  /**
   * Сколько низа вьюпорта занято не списком: панель ввода, клавиатура,
   * безопасная зона.
   *
   * Одно посчитанное значение на всё, что упирается в низ. Список сам:
   *
   * - ставит распорку в конце контента — она часть контента, и последняя строка
   *   честно останавливается над панелью;
   * - поднимает смещение вместе с клавиатурой — одной распорки мало, она
   *   добавляется в конец, а видимые строки не двигает;
   * - отодвигает индикатор скролла: тот живёт в координатах `ScrollView` и без
   *   отступа доходит до кромки экрана;
   * - отодвигает якорь конечной кромки: по умолчанию он встаёт у самого низа
   *   вьюпорта, то есть под панелью. Набор прилипания может задать свой
   *   `offset` — он приоритетнее.
   *
   * Считать отступ каждому самостоятельно — значит получить столько же
   * расходящихся ответов, а расхождение видно глазом.
   *
   * Shared value, а не число: величина меняется вместе с клавиатурой, и всё
   * перечисленное обязано ехать с ней в один кадр — расчёт целиком на
   * UI-потоке, без единого рендера.
   *
   * iOS сам добавляет safe area к инсетам индикатора; здесь она уже входит в
   * значение, поэтому авто-подстройка отключается — иначе отступ был бы двойным.
   *
   * При `horizontal` отступ отсчитывается от конечной кромки оси, то есть от
   * правого края. Механика та же, но повода для неё обычно нет: клавиатура
   * занимает низ экрана, а низ горизонтального списка — это его поперечная
   * сторона, и длину оси она не отнимает.
   */
  insetEnd?: SharedValue<number>;

  /** Пороги видимости и их обработчики. */
  viewabilityPairs?: IAnchorListViewabilityPair<TItem>[];
  /** Состояние списка на UI-потоке: анимации без единого рендера. */
  sharedValues?: IAnchorListSharedValues;
  /**
   * Состояние списка для JS: подписка с перерисовкой.
   *
   * Создаётся через `useAnchorListState()` вне списка и читается через
   * `useAnchorListValue(state, name)` — в том числе из соседних компонентов, которым
   * список недоступен. Для анимаций используйте `sharedValues`.
   */
  state?: AnchorListState;

  /**
   * Скролл подошёл к началу контента — пора подгружать предыдущую страницу.
   *
   * Вызывается один раз на вход в пороговую зону. Повторно — на новом жесте
   * к этой кромке или когда список изменился, а кромка всё ещё в зоне: у конца
   * — всегда (пришла порция, но её не хватило), у начала — пока контент
   * короче вьюпорта. Свой флаг «уже гружу» всё равно нужен.
   */
  onStartReached?: (info: { distanceFromStart: number }) => void;
  /** Порог начала в долях вьюпорта. */
  onStartReachedThreshold?: number;
  /** Скролл подошёл к концу контента; см. {@link IAnchorListProps.onStartReached}. */
  onEndReached?: (info: { distanceFromEnd: number }) => void;
  /** Порог конца в долях вьюпорта. */
  onEndReachedThreshold?: number;
  /** Первая раскладка завершена, стартовый скролл применён. */
  onLoad?: () => void;

  /** Размер вьюпорта изменился. */
  onLayout?: (event: LayoutChangeEvent) => void;
  /** Размер контента изменился. */
  onContentSizeChange?: (width: number, height: number) => void;
  /** Палец лёг на экран: внешняя логика позиции обязана уступить жесту. */
  onScrollBeginDrag?: () => void;
  /** Палец отпущен; дальше возможна инерция. */
  onScrollEndDrag?: () => void;

  /**
   * Оттяжка за кромку (iOS), по умолчанию `false`.
   *
   * Включается под pull-to-refresh и прочие эффекты резинки. Расчёт списка
   * её не видит: в JS смещение уходит зажатым в пределы контента, а прилипание
   * и `sharedValues.scrollOffset` получают его как есть и едут вместе с
   * контентом.
   */
  bounces?: boolean;
  /** Показывать индикатор прокрутки вдоль оси списка; по умолчанию — да. */
  showsScrollIndicator?: boolean;
  /**
   * Касания при открытой клавиатуре — как у `ScrollView`. С `"handled"` нажатие
   * на кнопку строки срабатывает сразу, а не только закрывает клавиатуру.
   */
  keyboardShouldPersistTaps?: "always" | "never" | "handled";
  /**
   * Замедление инерции — как у `ScrollView`. Со снапом `"fast"` даёт короткий
   * бросок от точки к точке.
   */
  decelerationRate?: "normal" | "fast" | number;
  /** Worklet-обработчики фаз скролла; см. {@link IAnchorListScrollHandlers}. */
  scrollHandlers?: IAnchorListScrollHandlers;
  /**
   * Обёртка вокруг внутреннего `ScrollView`.
   *
   * Получает готовый элемент и обязана вернуть его ровно один раз — например
   * внутри `GestureDetector`, когда жест должен работать одновременно с
   * нативным жестом самого `ScrollView` (pull-to-refresh на Android). Обёртка
   * над всем списком так не может: детектор цепляется к своему прямому
   * ребёнку, а это была бы внешняя `View`, а не скролл.
   */
  renderScrollView?: (scrollView: ReactElement) => ReactElement;
  /**
   * Сдвиг списка вдоль оси скролла, px — трансформом на UI-потоке.
   *
   * Двигает `ScrollView` вместе со слоем прилипших копий: слой живёт снаружи
   * скролла, и сдвиг, сделанный внутри `renderScrollView`, его не задевал —
   * копия оставалась на месте, пока контент ехал за пальцем (pull-to-refresh
   * на Android). Расчёт списка сдвига не видит: это не смещение скролла.
   */
  contentTranslate?: SharedValue<number>;

  /** Стиль обёртки списка: сюда идут размеры и фон. */
  style?: StyleProp<ViewStyle>;
  /** Стиль контента внутри ScrollView: отступы вокруг элементов. */
  contentContainerStyle?: StyleProp<ViewStyle>;
  /**
   * Ref нижележащего ScrollView. Нужен тем, кто двигает позицию с UI-потока —
   * например компенсации клавиатуры.
   */
  refScrollView?: AnimatedRef<Animated.ScrollView>;
}

/**
 * Пропы списка: собственные и пропы `ScrollView`, которые список пропускает
 * насквозь. См. {@link IAnchorListOwnProps} и {@link AnchorListScrollViewProps}.
 */
export interface IAnchorListProps<TItem>
  extends IAnchorListOwnProps<TItem>, AnchorListScrollViewProps {}
