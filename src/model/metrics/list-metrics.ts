import { ItemSizes, snapToPixel } from "./item-sizes";
import type { IListDataChange } from "./key-index";
import { KeyIndex } from "./key-index";
import { PrefixPositions } from "./prefix-positions";
import type { AnchorListSizeCache } from "./size-cache";

/** Настройки раскладки списка. */
export interface IAnchorListMetricsOptions {
  estimatedItemSize: number;
  /** Кэш измерений, переживающий список; см. {@link AnchorListSizeCache}. */
  sizeCache?: AnchorListSizeCache;
  /**
   * Физических пикселей в точке: оценки и зазоры встают на сетку экрана.
   *
   * Измеренные размеры уже на ней. Оставь дробными остальные — позиции строк
   * попадали бы между пикселями и при каждом сдвиге округлялись по-новому.
   */
  pixelRatio?: number;
  /**
   * Шаг, которым нативный слой сдвигает скролл, в точках; без него — точка.
   *
   * Оценки кратны ему: иначе сдвиг на высоту строк, вставших по оценке, не
   * делился бы на шаг, и остаток был бы виден как сдвиг на пиксель.
   */
  shiftStep?: number;
}

/** Расхождение с посчитанным размером меньше этого — шум сложения дробных. */
const SIZE_DRIFT = 0.001;

/** Зазоры перед строками: одно число на весь список или по числу на строку. */
export type ListGaps = number | readonly number[];

/** Зазор перед строкой; у первой его нет. */
const getGapAt = (gaps: ListGaps, index: number): number => {
  if (index === 0) return 0;

  return typeof gaps === "number" ? gaps : (gaps[index] ?? 0);
};

/**
 * Размеры и позиции элементов — единая точка входа для всей раскладки.
 *
 * Зачем нужен: собирает три независимые части в один интерфейс, которым
 * пользуются диапазон отрисовки, прилипание, видимость и удержание позиции:
 * - {@link KeyIndex} — адресация по ключу и точка расхождения данных;
 * - {@link ItemSizes} — приоритет источников размера;
 * - {@link PrefixPositions} — ленивые префиксные суммы.
 *
 * Какую проблему решает: держит их согласованными. Любое изменение размера
 * обязано пометить позиции грязными ровно с того индекса, где оно случилось, —
 * забыть об этом значит получить раскладку, расходящуюся с содержимым, а
 * пометить с нуля значит пересчитывать весь список на каждое измерение.
 */
export class ListMetrics {
  private readonly index = new KeyIndex();
  private readonly sizes: ItemSizes;
  private readonly positions: PrefixPositions;
  /**
   * Зазор перед каждой строкой, параллельно ключам.
   *
   * По индексу, а не по ключу: зазор — свойство пары соседей, и при вставке
   * выше он у той же строки может стать другим. Пересчитывается вместе с
   * данными, как и типы. Одинаковый у всех зазор — одним числом: массив ради
   * него пришлось бы собирать и сравнивать на каждой смене данных.
   */
  private gaps: ListGaps = 0;

  private readonly pixelRatio: number | undefined;
  /** Без общего кэша знать о новой строке заранее неоткуда. */
  private readonly hasSizeCache: boolean;

  constructor({
    estimatedItemSize,
    sizeCache,
    pixelRatio,
    shiftStep = 1,
  }: IAnchorListMetricsOptions) {
    this.pixelRatio = pixelRatio;
    this.hasSizeCache = sizeCache !== undefined;
    this.sizes = new ItemSizes({
      estimatedItemSize,
      sizeCache,
      // Без сетки экрана шаг не нужен: размеры остаются как есть.
      pixelRatio: pixelRatio === undefined ? undefined : 1 / shiftStep,
    });
    this.positions = new PrefixPositions({
      getCount: () => this.index.getCount(),
      getSize: index => this.resolveSlot(index),
      getGap: index => getGapAt(this.gaps, index),
    });
  }

  /**
   * Привязка к новым данным.
   *
   * @param gaps зазор перед каждой строкой или один на всех; без него зазоров
   * нет.
   * @param change чем данные отличаются от прежних. С ним раскладка правится на
   * месте; без него — считается заново с точки расхождения.
   * @returns индекс, с которого раскладка поехала: до него позиции остались
   * прежними и пересчёт не нужен.
   */
  setItems(
    keys: string[],
    types: string[],
    gaps: ListGaps = 0,
    change?: IListDataChange,
  ): number {
    const oldGaps = this.gaps;
    const oldCount = this.index.getCount();
    const keysDivergedAt = this.index.setItems(keys, types, change);

    this.gaps = this.snapGaps(gaps);

    // До раскладки: она спросит оценки сразу и запомнит их навсегда.
    const areEstimatesChanged = this.learnKnownSizes(keys, types, change);

    if (change) {
      const { start, removed, added } = this.includeGapChange(
        change,
        oldGaps,
        oldCount,
        keys.length,
      );

      this.positions.splice(start, removed, added, index =>
        getGapAt(oldGaps, index),
      );

      if (areEstimatesChanged) {
        this.positions.markDirty(0);

        return 0;
      }

      return start;
    }

    // Зазор может смениться и при тех же ключах — отредактированное сообщение
    // сменило группу. Совпадение ключей о раскладке тогда ничего не говорит.
    const divergedAt = areEstimatesChanged
      ? 0
      : Math.min(keysDivergedAt, this.findGapDivergence(oldGaps, keys.length));

    this.positions.markDirty(divergedAt);

    return divergedAt;
  }

  /**
   * Учесть в средних размеры, которые кэш знает о пришедших строках.
   *
   * @returns true, если от этого сменились оценки прежних строк.
   */
  private learnKnownSizes(
    keys: string[],
    types: string[],
    change: IListDataChange | undefined,
  ): boolean {
    if (!this.hasSizeCache) return false;

    const from = change?.start ?? 0;
    const to = change ? change.start + change.added : keys.length;
    let isChanged = false;

    for (let index = from; index < to; index++) {
      if (this.sizes.learn(keys[index]!, types[index]!)) isChanged = true;
    }

    return isChanged;
  }

  private snapGaps(gaps: ListGaps): ListGaps {
    const { pixelRatio } = this;

    if (pixelRatio === undefined) return gaps;

    return typeof gaps === "number"
      ? snapToPixel(gaps, pixelRatio)
      : gaps.map(gap => snapToPixel(gap, pixelRatio));
  }

  /**
   * Правка, расширенная до строк со сменившимся зазором.
   *
   * Зазор — свойство пары соседей: строка вне правки могла остаться той же, а
   * зазор перед ней — смениться.
   */
  private includeGapChange(
    change: IListDataChange,
    oldGaps: ListGaps,
    oldCount: number,
    count: number,
  ): IListDataChange {
    // Одно и то же число на весь список: сравнивать по строкам нечего.
    if (typeof this.gaps === "number" && this.gaps === oldGaps) return change;

    let start = 0;

    while (
      start < change.start &&
      getGapAt(this.gaps, start) === getGapAt(oldGaps, start)
    ) {
      start++;
    }

    const tailLimit = count - change.start - change.added;
    let tail = 0;

    while (
      tail < tailLimit &&
      getGapAt(this.gaps, count - 1 - tail) ===
        getGapAt(oldGaps, oldCount - 1 - tail)
    ) {
      tail++;
    }

    return {
      start,
      removed: oldCount - tail - start,
      added: count - tail - start,
    };
  }

  /**
   * Первый индекс, где новые зазоры расходятся со старыми.
   *
   * @param count длина новых данных — она же ответ «расхождения нет».
   */
  private findGapDivergence(previous: ListGaps, count: number): number {
    if (typeof this.gaps === "number" && this.gaps === previous) return count;

    for (let index = 0; index < count; index++) {
      if (getGapAt(previous, index) !== getGapAt(this.gaps, index)) {
        return index;
      }
    }

    return count;
  }

  /** Зазор перед элементом; у первого и без настройки — ноль. */
  getGap(index: number): number {
    return getGapAt(this.gaps, index);
  }

  /** Размер, объявленный пропом: элемент не участвует в измерении. */
  setFixedSize(key: string, size: number): void {
    const index = this.index.getIndexByKey(key);
    const before = index === undefined ? 0 : this.getSlot(index);

    if (!this.sizes.setFixed(key, size)) return;

    this.applyResize(index, before);
  }

  /** Поедет ли раскладка от такого измерения. */
  willResize(key: string, size: number): boolean {
    return this.sizes.willResize(key, size);
  }

  /**
   * Результат измерения ячейки.
   *
   * @returns true, если раскладка изменилась.
   */
  setMeasuredSize(key: string, size: number): boolean {
    const index = this.index.getIndexByKey(key);
    const type = index === undefined ? "" : this.index.getType(index);
    const before = index === undefined ? 0 : this.getSlot(index);
    // До первого замера типа его строки оценены догадкой из пропа. Этот замер
    // задаёт им среднее — размеры меняются разом по всему списку, и кэш позиций
    // обязан узнать об этом явно: молча изменившийся размер он бы не заметил.
    const firstOfType = !this.sizes.hasAverage(type);

    if (!this.sizes.setMeasured(key, size, type)) return false;

    this.applyResize(index, before);

    if (firstOfType) this.positions.markDirty(0);

    return true;
  }

  /** Размер известен точно: измерен или объявлен пропом. */
  hasMeasured(key: string): boolean {
    return this.sizes.isKnown(key);
  }

  /** Размер объявлен через `getFixedItemSize`; `onLayout` для него не нужен. */
  hasFixedSize(key: string): boolean {
    return this.sizes.isFixed(key);
  }

  /** Элемент ждёт первого измерения и места пока не занимает. */
  isPending(key: string): boolean {
    return this.sizes.isPending(key);
  }

  /** Пометить появившийся элемент: до измерения он не занимает места. */
  markPending(key: string): void {
    const index = this.index.getIndexByKey(key);
    const before = index === undefined ? 0 : this.getSlot(index);

    if (!this.sizes.markPending(key)) return;

    this.applyResize(index, before);
  }

  /** Есть ли элементы, ждущие первого измерения. */
  hasPending(): boolean {
    return this.sizes.hasPending();
  }

  /**
   * Индексы ожидающих элементов.
   *
   * Их обязан отрисовать список: измерить неотрисованное нечем, а нулевой слот
   * схлопывает их в одну точку — сами в диапазон отрисовки они не попадут и
   * останутся нулевыми навсегда.
   */
  getPendingIndices(): number[] {
    const indices: number[] = [];

    for (const key of this.sizes.getPendingKeys()) {
      const index = this.index.getIndexByKey(key);

      if (index !== undefined) indices.push(index);
    }

    return indices;
  }

  /** Вернуть ожидающим элементам обычный размер. */
  clearPending(): void {
    const cleared = this.sizes.clearPending();

    if (cleared.length === 0) return;

    // Поштучно, а не «всё ниже первого устарело»: место меняется у десятка
    // строк, а суммарная высота после общего сброса считалась бы заново.
    for (const key of cleared) {
      const index = this.index.getIndexByKey(key);

      if (index !== undefined) this.applyResize(index, -this.getOwnGap(index));
    }
  }

  /** Размер элемента: измеренный, объявленный или оценочный. */
  getSize(index: number): number {
    // Строка, ждущая замера, для всех, кроме позиций, нулевая.
    return Math.max(0, this.getSlot(index));
  }

  /** Сколько строка занимает в позициях; см. {@link resolveSlot}. */
  private getSlot(index: number): number {
    const slot = this.resolveSlot(index);
    const cached = this.positions.getCachedSize(index);

    // Общий кэш измерений мог пополнить соседний список: позиции посчитаны по
    // прежнему размеру, и строка легла бы поверх следующей.
    if (cached !== undefined && Math.abs(cached - slot) > SIZE_DRIFT) {
      this.positions.resize(index, slot - cached);
    }

    return slot;
  }

  /**
   * Место строки в позициях: её размер, а у ждущей замера — минус свой зазор.
   *
   * Зазор появляется вместе с данными, а высота — с замером. Учтённый раньше
   * высоты, он сдвигал соседей дважды: у конца чата низ проседал на зазор, а
   * потом лента возвращала его анимацией. Вычтенный здесь, он приходит вместе с
   * высотой — одним сдвигом.
   */
  private resolveSlot(index: number): number {
    const key = this.index.getKey(index);

    return key !== undefined && this.sizes.isPending(key)
      ? -this.getOwnGap(index)
      : this.resolveSize(index);
  }

  /**
   * Зазор, который строка добавляет в список.
   *
   * У первой перед ней зазора нет, но общий всё равно её: он ложится между ней
   * и прежней первой.
   */
  private getOwnGap(index: number): number {
    return typeof this.gaps === "number"
      ? this.gaps
      : getGapAt(this.gaps, index);
  }

  /** Размер из источника, без сверки с посчитанными позициями. */
  private resolveSize(index: number): number {
    return this.sizes.resolve(
      this.index.getKey(index),
      this.index.getType(index),
    );
  }

  /** Точно известный размер по ключу; `undefined` — есть только оценка. */
  getSizeByKey(key: string): number | undefined {
    return this.sizes.getKnown(key);
  }

  /** Позиция элемента в координатах элементов: шапка в них не входит. */
  getPosition(index: number): number {
    return this.positions.getPosition(index);
  }

  /** Позиция элемента по ключу; undefined — ключа нет в данных. */
  getPositionByKey(key: string): number | undefined {
    const index = this.index.getIndexByKey(key);

    return index === undefined ? undefined : this.getPosition(index);
  }

  /** Полная высота всех элементов, без шапки, подвала и распорок. */
  getTotalSize(): number {
    // Ждут все строки — вычтен зазор, которого в сумме нет.
    return Math.max(0, this.positions.getTotal());
  }

  /** Индекс элемента по ключу; undefined — ключа нет в данных. */
  getIndexByKey(key: string): number | undefined {
    return this.index.getIndexByKey(key);
  }

  /** Ключ элемента; undefined — индекс вне данных. */
  getKey(index: number): string | undefined {
    return this.index.getKey(index);
  }

  /** Сколько элементов в раскладке. */
  getCount(): number {
    return this.index.getCount();
  }

  /** Последний элемент, начинающийся не ниже смещения. */
  findIndexAtOffset(offset: number): number {
    return this.positions.findIndexAtOffset(offset);
  }

  /**
   * Изменение размера одной строки.
   *
   * Ключа может не быть в текущих данных: измерение доставляется асинхронно и
   * вполне переживает смену списка. В раскладке такой строки нет, и двигать в
   * ней нечего: размер запомнен, и строка прочитает его, когда появится.
   */
  private applyResize(index: number | undefined, before: number): void {
    if (index === undefined) return;

    this.positions.resize(index, this.resolveSlot(index) - before);
  }
}
