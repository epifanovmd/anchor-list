/** Зависимости расчёта позиций. */
export interface IPrefixPositionsOptions {
  getCount: () => number;
  getSize: (index: number) => number;
  /**
   * Зазор перед элементом; у первого — ноль.
   *
   * Зазор лежит между слотами, а не в них: в размер строки он не входит, в
   * позицию следующей — входит. Так слот строки равен её содержимому, и всё,
   * что считается по слоту — видимость, прилипание, замер, — считается по
   * содержимому.
   */
  getGap?: (index: number) => number;
}

/**
 * Позиции элементов как префиксные суммы их размеров.
 *
 * Зачем нужны: позиция строки — это сумма высот всех строк выше неё. Считать её
 * заново на каждое обращение значит проходить весь список на каждый кадр
 * скролла.
 *
 * Какие проблемы решает:
 * - **пересчёт ленивый**: суммы доводятся до запрошенного индекса, а не до
 *   конца списка. Измерения прилетают около вьюпорта, и позиции спрашивают там
 *   же — значит измерение стоит десятка итераций, а не длины списка. Хвост
 *   досчитается, когда скролл до него дойдёт;
 * - **суммарная высота правится на месте**: она нужна на каждом пересчёте
 *   раскладки, и считать её проходом по хвосту значит сводить ленивость на
 *   нет. Изменение размера строки прибавляется к ней напрямую, а полный проход
 *   остаётся только для смены данных, где меняется и состав списка;
 * - **размеры помнятся по индексу**: спросить размер строки — это несколько
 *   поисков в `Map` по строковому ключу, и на списке в десятки тысяч строк
 *   пересчёт позиций состоял бы из них целиком. Замер строки, вставленной
 *   сверху, делает устаревшими позиции всего, что ниже, — но не размеры, и
 *   пересчёт остаётся сложением чисел;
 * - **правка данных сдвигает, а не сбрасывает**: у строк, переживших изменение,
 *   размеры те же, сменился только индекс — см. {@link splice}.
 */
export class PrefixPositions {
  private readonly options: IPrefixPositionsOptions;

  private positions: number[] = [];
  /** Размеры по индексу; достоверны первые {@link sized}. */
  private sizes: number[] = [];
  private sized = 0;
  /** Сколько позиций посчитано и не устарело. */
  private valid = 0;
  private total = 0;
  /** Суммарную высоту нельзя починить на месте — нужен проход по всему списку. */
  private totalDirty = true;

  constructor(options: IPrefixPositionsOptions) {
    this.options = options;
  }

  /**
   * Позиции с этого индекса устарели.
   *
   * Для смены данных: состав списка меняется, и суммарную высоту приходится
   * считать заново.
   */
  markDirty(index: number): void {
    if (index < this.valid) this.valid = Math.max(0, index);
    if (index < this.sized) this.sized = Math.max(0, index);

    this.totalDirty = true;
  }

  /**
   * Состав списка изменился в одном месте.
   *
   * Зачем: дозагрузка, вставка и правка одной строки оставляют почти все строки
   * прежними, и спрашивать их размеры заново — цена всего списка за одно
   * сообщение. Здесь читаются размеры только новых строк, остальные переезжают
   * вместе со своим индексом, а суммарная высота правится разницей.
   *
   * Вызывается, когда `getCount`, `getSize` и `getGap` уже отвечают по новым
   * данным.
   *
   * @param start первый изменившийся индекс.
   * @param removed сколько строк с него ушло.
   * @param added сколько пришло на их место.
   * @param getOldGap зазор перед строкой в прежних данных.
   */
  splice(
    start: number,
    removed: number,
    added: number,
    getOldGap: (index: number) => number,
  ): void {
    const count = this.options.getCount();
    const oldCount = count - added + removed;

    // Чинить нечего: размеры посчитаны не до конца, и сумма неизвестна.
    if (this.totalDirty || this.sized < oldCount) {
      this.markDirty(start);

      return;
    }

    let total = this.total;

    // Зазор строки за изменившимся куском — тоже его часть: у бывшей первой
    // строки списка зазора не было, у новой — уже нет.
    const oldEnd = Math.min(oldCount, start + removed + 1);
    const newEnd = Math.min(count, start + added + 1);

    for (let index = start; index < oldEnd; index++) {
      if (index > 0) total -= getOldGap(index);
      if (index < start + removed) total -= this.sizes[index]!;
    }

    const fresh = new Array<number>(added);

    for (let index = start; index < newEnd; index++) {
      total += this.gapBefore(index);
      if (index < start + added) {
        const size = this.options.getSize(index);

        fresh[index - start] = size;
        total += size;
      }
    }

    this.sizes = this.sizes
      .slice(0, start)
      .concat(fresh, this.sizes.slice(start + removed, oldCount));
    this.sized = count;
    this.total = total;
    // Позиция самой строки `start` от прежнего соседа сверху не зависит, но
    // зазор перед ней мог смениться.
    if (start < this.valid) this.valid = start;
  }

  /**
   * Размер строки изменился на известную величину.
   *
   * Позиция самой строки от этого не двигается — двигаются те, что ниже.
   * Суммарная высота правится разницей, без прохода по хвосту.
   */
  resize(index: number, delta: number): void {
    if (index + 1 < this.valid) this.valid = index + 1;
    if (index < this.sized) this.sizes[index]! += delta;

    if (!this.totalDirty) this.total += delta;
  }

  /** Размер, по которому посчитаны позиции; `undefined` — ещё не спрашивался. */
  getCachedSize(index: number): number | undefined {
    return index < this.sized ? this.sizes[index] : undefined;
  }

  /** Размер по индексу; спрашивается у источника один раз. */
  private sizeAt(index: number): number {
    if (index < this.sized) return this.sizes[index]!;

    const size = this.options.getSize(index);

    // Подряд, без дырок: достоверным считается только начало массива.
    if (index === this.sized) {
      this.sizes[index] = size;
      this.sized = index + 1;
    }

    return size;
  }

  /** Зазор перед элементом; без настройки — ноль. */
  private gapBefore(index: number): number {
    return index === 0 ? 0 : (this.options.getGap?.(index) ?? 0);
  }

  /** Позиция элемента; при необходимости досчитывается от последней чистой. */
  getPosition(index: number): number {
    this.extend(index);

    return this.positions[index] ?? 0;
  }

  /** Полная высота всех элементов, без шапки, подвала и распорок. */
  getTotal(): number {
    if (!this.totalDirty) return this.total;

    const count = this.options.getCount();

    this.extend(count - 1);
    this.total =
      count === 0 ? 0 : this.positions[count - 1]! + this.sizeAt(count - 1);
    this.totalDirty = false;

    return this.total;
  }

  /**
   * Последний элемент, начинающийся не ниже смещения. Бинарный поиск.
   *
   * Суммы доводятся ровно до строки, накрывающей смещение: искать по всему
   * списку незачем, а считать его целиком — тем более.
   */
  findIndexAtOffset(offset: number): number {
    const count = this.options.getCount();

    if (count === 0) return 0;

    this.extendPast(offset);

    let low = 0;
    let high = this.valid - 1;

    while (low < high) {
      const mid = Math.floor((low + high + 1) / 2);

      if (this.positions[mid]! <= offset) {
        low = mid;
      } else {
        high = mid - 1;
      }
    }

    return low;
  }

  /** Досчитать суммы до индекса включительно. */
  private extend(upTo: number): void {
    const count = this.options.getCount();

    if (this.positions.length > count) this.positions.length = count;
    if (this.valid > count) this.valid = count;
    if (this.sized > count) this.sized = count;

    const target = Math.min(upTo, count - 1);

    if (target < this.valid) return;

    let position =
      this.valid === 0
        ? 0
        : this.positions[this.valid - 1]! + this.sizeAt(this.valid - 1);

    for (let index = this.valid; index <= target; index++) {
      position += this.gapBefore(index);
      this.positions[index] = position;
      position += this.sizeAt(index);
    }

    this.valid = target + 1;
  }

  /** Досчитать суммы до строки, накрывающей смещение. */
  private extendPast(offset: number): void {
    const count = this.options.getCount();

    this.extend(0);

    let position =
      this.positions[this.valid - 1]! + this.sizeAt(this.valid - 1);

    while (this.valid < count && position <= offset) {
      const index = this.valid;

      position += this.gapBefore(index);
      this.positions[index] = position;
      this.valid = index + 1;
      position += this.sizeAt(index);
    }
  }
}
