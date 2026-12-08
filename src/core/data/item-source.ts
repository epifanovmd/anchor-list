import type { ListMetrics } from "../../model";

/**
 * Сколько появившихся элементов держать без места до измерения.
 *
 * Каждый такой элемент приходится смонтировать, чтобы измерить. Пачка размером
 * с подгруженную страницу истории смонтировалась бы разом — дороже, чем полоса
 * на кадр, ради которой всё и затевалось. У большой пачки ждут замера только
 * ближайшие к прежним строкам — см. {@link pickPending}; остальные идут по
 * среднему.
 */
const PENDING_LIMIT = 32;

const DEFAULT_ITEM_TYPE = "";

/**
 * Какие из появившихся элементов ждут замера.
 *
 * Пачка в пределе — вся. Большая — {@link PENDING_LIMIT} ближайших к
 * прежним строкам: в кадр попадают именно они. Страница истории, пришедшая,
 * пока пользователь у верха, встаёт вплотную к тому, на что он смотрит, — и,
 * встань эти строки по оценке, на кадр между ними видны полосы фоном списка.
 * Дальние строки за кадром, им хватает среднего. Если прежних строк не
 * осталось — данные сменились целиком, — прилегать не к чему.
 */
const pickPending = (keys: string[], appeared: Set<string>): string[] => {
  if (appeared.size <= PENDING_LIMIT) return [...appeared];
  if (appeared.size === keys.length) return [];

  // Расстояние до ближайшей прежней строки — двумя проходами по данным.
  const distance = new Array<number>(keys.length).fill(Infinity);
  let last = -Infinity;

  for (let index = 0; index < keys.length; index++) {
    if (!appeared.has(keys[index]!)) last = index;
    distance[index] = index - last;
  }

  last = Infinity;
  for (let index = keys.length - 1; index >= 0; index--) {
    if (!appeared.has(keys[index]!)) last = index;
    distance[index] = Math.min(distance[index]!, last - index);
  }

  return keys
    .map((key, index) => ({ key, distance: distance[index]! }))
    .filter(({ key }) => appeared.has(key))
    .sort((a, b) => a.distance - b.distance)
    .slice(0, PENDING_LIMIT)
    .map(({ key }) => key);
};

/** Функции извлечения, объявленные пропами списка. */
export interface IItemSourceExtractors<TItem> {
  keyExtractor: (item: TItem, index: number) => string;
  getItemType?: (item: TItem, index: number) => string;
  getFixedItemSize?: (
    item: TItem,
    index: number,
    type: string,
  ) => number | undefined;
  /** Зазор перед каждой строкой, кроме первой. */
  gap?: number;
  /** Зазор перед конкретной строкой; перекрывает общий. */
  getItemGap?: (item: TItem, index: number) => number;
}

/** Зависимости разбора данных. */
export interface IItemSourceOptions {
  metrics: ListMetrics;
}

/**
 * Разбор данных списка в ключи и типы.
 *
 * Зачем нужен: единственное место, где массив элементов превращается во всё
 * остальное — ключи, типы, объявленные размеры и пометки «ещё не измерен».
 * Дальше по списку данные уже не разбираются: ядро работает ключами и
 * индексами.
 *
 * Какие проблемы решает:
 * - находит появившиеся элементы и помечает их не занимающими места, чтобы на
 *   кадр вставки не разошлись отведённый слот и нарисованная высота;
 * - ограничивает размер такой пачки: смонтировать разом страницу истории ради
 *   измерения дороже, чем полоса на один кадр.
 */
export class ItemSource<TItem> {
  private readonly metrics: ListMetrics;
  private keys: string[] = [];
  private types: string[] = [];

  constructor({ metrics }: IItemSourceOptions) {
    this.metrics = metrics;
  }

  /** Разобрать данные и передать раскладке новые ключи, типы и размеры. */
  apply(
    data: readonly TItem[],
    {
      keyExtractor,
      getItemType,
      getFixedItemSize,
      gap = 0,
      getItemGap,
    }: IItemSourceExtractors<TItem>,
  ): void {
    // Первое наполнение не в счёт: там новые все, и до измерений список всё
    // равно не показан.
    const appeared = this.keys.length === 0 ? undefined : new Set<string>();
    // Зазоры считаются вместе с ключами: зазор — свойство пары соседей, и
    // любая перестановка данных меняет его у тех же строк.
    const hasGaps = gap !== 0 || getItemGap !== undefined;
    const gaps = hasGaps ? new Array<number>(data.length) : undefined;

    this.keys = new Array<string>(data.length);
    this.types = new Array<string>(data.length);

    for (let index = 0; index < data.length; index++) {
      const item = data[index]!;
      const key = keyExtractor(item, index);
      const type = getItemType?.(item, index) ?? DEFAULT_ITEM_TYPE;

      if (appeared && this.metrics.getIndexByKey(key) === undefined) {
        appeared.add(key);
      }

      this.keys[index] = key;
      this.types[index] = type;
      if (gaps) gaps[index] = getItemGap?.(item, index) ?? gap;

      const fixedSize = getFixedItemSize?.(item, index, type);

      if (fixedSize !== undefined) this.metrics.setFixedSize(key, fixedSize);
    }

    this.metrics.setItems(this.keys, this.types, gaps);

    // Появившийся элемент не занимает места, пока его не измерили: иначе на
    // кадр разошлись бы отведённое место и нарисованная высота.
    if (appeared && appeared.size > 0) {
      for (const key of pickPending(this.keys, appeared)) {
        this.metrics.markPending(key);
      }
    }
  }

  /** Ключ элемента; undefined — индекс вне данных. */
  getKey(index: number): string | undefined {
    return this.keys[index];
  }

  /** Тип элемента; без `getItemType` у всех строк он общий. */
  getType(index: number): string {
    return this.types[index] ?? DEFAULT_ITEM_TYPE;
  }

  /** Сколько элементов в данных. */
  getCount(): number {
    return this.keys.length;
  }
}
