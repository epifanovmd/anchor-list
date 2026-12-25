import type { IListDataChange, ListMetrics } from "../../model";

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
const pickPending = (
  keys: string[],
  appeared: Set<string>,
  { start, added }: IListDataChange,
  limit: number,
): string[] => {
  if (limit <= 0) return [];
  if (appeared.size <= limit) return [...appeared];
  if (appeared.size === keys.length) return [];

  // Расстояние до ближайшей прежней строки — двумя проходами по правке: все
  // строки вне её прежние.
  const distance = new Array<number>(added);
  let last = start > 0 ? start - 1 : -Infinity;

  for (let offset = 0; offset < added; offset++) {
    if (!appeared.has(keys[start + offset]!)) last = start + offset;
    distance[offset] = start + offset - last;
  }

  last = start + added < keys.length ? start + added : Infinity;
  for (let offset = added - 1; offset >= 0; offset--) {
    if (!appeared.has(keys[start + offset]!)) last = start + offset;
    distance[offset] = Math.min(distance[offset]!, last - start - offset);
  }

  return distance
    .map((value, offset) => ({ key: keys[start + offset]!, distance: value }))
    .filter(({ key }) => appeared.has(key))
    .sort((a, b) => a.distance - b.distance)
    .slice(0, limit)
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

/**
 * Смотрит ли функция на индекс элемента.
 *
 * По числу объявленных параметров: `item => item.id` индекса не видит. Функция,
 * объявившая его, считается зависимой, даже если не пользуется, — ошибиться в
 * эту сторону стоит полного разбора, а в обратную — чужих ключей.
 */
const usesIndex = (extractor: { length: number } | undefined): boolean =>
  extractor !== undefined && extractor.length !== 1;

/** Заменить кусок массива, не трогая исходный. */
const spliceArray = <T>(
  source: T[],
  { start, removed }: IListDataChange,
  added: T[],
): T[] => source.slice(0, start).concat(added, source.slice(start + removed));

/** Зависимости разбора данных. */
export interface IItemSourceOptions {
  metrics: ListMetrics;
  /**
   * Скольким из появившихся ждать замера; без него — сколько позволяет предел.
   *
   * Ждущую строку приходится смонтировать. Ради правки далеко от экрана это
   * десятки строк, которых никто не увидит, — им хватает среднего.
   */
  getAwaitLimit?: (change: IListDataChange) => number;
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
  private readonly getAwaitLimit: IItemSourceOptions["getAwaitLimit"];
  private keys: string[] = [];
  private types: string[] = [];
  /** Данные и функции прошлого разбора: по ним ищется, что изменилось. */
  private data: readonly TItem[] = [];
  private extractors: IItemSourceExtractors<TItem> | undefined;

  constructor({ metrics, getAwaitLimit }: IItemSourceOptions) {
    this.metrics = metrics;
    this.getAwaitLimit = getAwaitLimit;
  }

  /** Разобрать данные и передать раскладке новые ключи, типы и размеры. */
  apply(
    data: readonly TItem[],
    extractors: IItemSourceExtractors<TItem>,
  ): void {
    const {
      keyExtractor,
      getItemType,
      getFixedItemSize,
      gap = 0,
      getItemGap,
    } = extractors;
    const isFirst = this.keys.length === 0;
    const known = isFirst ? undefined : this.findChange(data, extractors);
    const change = known ?? {
      start: 0,
      removed: this.keys.length,
      added: data.length,
    };
    // Первое наполнение не в счёт: там новые все, и до измерений список всё
    // равно не показан.
    const appeared = isFirst ? undefined : new Set<string>();
    const keys = new Array<string>(change.added);
    const types = new Array<string>(change.added);
    const fixed: [string, number][] = [];

    for (let offset = 0; offset < change.added; offset++) {
      const index = change.start + offset;
      const item = data[index]!;
      const key = keyExtractor(item, index);
      const type = getItemType?.(item, index) ?? DEFAULT_ITEM_TYPE;

      if (appeared && this.metrics.getIndexByKey(key) === undefined) {
        appeared.add(key);
      }

      keys[offset] = key;
      types[offset] = type;

      const fixedSize = getFixedItemSize?.(item, index, type);

      if (fixedSize !== undefined) fixed.push([key, fixedSize]);
    }

    this.keys = known ? spliceArray(this.keys, known, keys) : keys;
    this.types = known ? spliceArray(this.types, known, types) : types;
    // Копия, а не ссылка: приложение вправе дописать прежний массив на месте и
    // передать его копию — сравнение с ним самим не нашло бы ничего нового.
    this.data = data.slice();
    this.extractors = {
      keyExtractor,
      getItemType,
      getFixedItemSize,
      gap,
      getItemGap,
    };

    // Объявленные размеры — до раскладки: она читает их сразу.
    for (const [key, size] of fixed) this.metrics.setFixedSize(key, size);

    this.metrics.setItems(
      this.keys,
      this.types,
      // Зазоры по элементам считаются по всем строкам: зазор — свойство пары
      // соседей, и правка меняет его у строк, которых сама не коснулась.
      getItemGap
        ? data.map((item, index) => getItemGap(item, index) ?? gap)
        : gap,
      known,
    );

    // Появившийся элемент не занимает места, пока его не измерили: иначе на
    // кадр разошлись бы отведённое место и нарисованная высота.
    if (appeared && appeared.size > 0) {
      const limit = Math.min(
        PENDING_LIMIT,
        this.getAwaitLimit?.(change) ?? PENDING_LIMIT,
      );

      for (const key of pickPending(this.keys, appeared, change, limit)) {
        this.metrics.markPending(key);
      }
    }
  }

  /**
   * Чем новые данные отличаются от прежних.
   *
   * Зачем: почти каждая смена данных — одна строка или страница, а разбор
   * всего списка на неё стоит как первое открытие: вызов `keyExtractor`,
   * `getItemType` и несколько поисков в `Map` на каждую строку. На десятках
   * тысяч строк это десятки миллисекунд на каждое пришедшее слово ответа.
   *
   * Сравнение по ссылке: прежний объект даёт прежние ключ, тип и размер. Это
   * верно, только пока прежние и сами функции, — новая функция вправе ответить
   * иначе, и список разбирается целиком.
   *
   * @returns undefined, если разобрать нужно всё.
   */
  private findChange(
    data: readonly TItem[],
    next: IItemSourceExtractors<TItem>,
  ): IListDataChange | undefined {
    const previous = this.data;
    const before = this.extractors;

    if (
      before?.keyExtractor !== next.keyExtractor ||
      before.getItemType !== next.getItemType ||
      before.getFixedItemSize !== next.getFixedItemSize
    ) {
      return undefined;
    }

    const min = Math.min(previous.length, data.length);
    let start = 0;

    while (start < min && previous[start] === data[start]) start++;

    let tail = 0;

    while (
      tail < min - start &&
      previous[previous.length - 1 - tail] === data[data.length - 1 - tail]
    ) {
      tail++;
    }

    // Строки за правкой сменили индекс. Функция, которая на него смотрит, даст
    // им другой ответ — переносить прежний нельзя.
    if (
      previous.length !== data.length &&
      tail > 0 &&
      (usesIndex(next.keyExtractor) ||
        usesIndex(next.getItemType) ||
        usesIndex(next.getFixedItemSize))
    ) {
      tail = 0;
    }

    return {
      start,
      removed: previous.length - tail - start,
      added: data.length - tail - start,
    };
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
