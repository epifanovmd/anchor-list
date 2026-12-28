import type { ListMetrics } from "../../model";

/** Насколько замер может быть ниже суммы элементов из-за округления, pt. */
const ROUNDING_TOLERANCE = 1;

/** Сколько последних раскладок помнить: замер отстаёт на кадр-другой. */
const PUBLISHED_HISTORY = 6;

/** Зависимости учёта высоты контента. */
export interface IContentSizeOptions {
  /** Высота строк и распорки конца: ровно та, что уходит в дерево. */
  metrics: Pick<ListMetrics, "getTotalSize">;
  /** Идёт ожидание пересчёта раскладки — замер относится к прошлому кадру. */
  isFlushPending: () => boolean;
}

/**
 * Фактическая высота контента ScrollView.
 *
 * Зачем нужна: из неё вычисляется граница скролла, а к ней ScrollView сам
 * подтягивает смещение при укорачивании контента. Удержанию позиции это знать
 * обязательно — иначе оно повторяет сдвиг, который нативный слой уже сделал.
 *
 * Какую проблему решает: сумма элементов эту высоту не покрывает. Сверху и снизу
 * лежат шапка, подвал и распорки, о размерах которых список не знает. Их
 * суммарный вклад берётся из замера и держится между обновлениями данных —
 * меняется он куда реже, чем сами элементы.
 */
export class ContentSize {
  private readonly options: IContentSizeOptions;

  /** Насколько контент выше суммы элементов: шапка, подвал, распорки. */
  private padding = 0;
  private measured = false;
  /** Замер, пришедший посреди отложенного пересчёта; см. {@link applyDeferred}. */
  private deferred: number | undefined;

  /** Высоты слоя строк, недавно ушедшие в дерево. */
  private published: number[] = [];

  constructor(options: IContentSizeOptions) {
    this.options = options;
  }

  /**
   * Замер от ScrollView.
   *
   * Откладывается, пока пересчёт раскладки отложен: сумма элементов в этот
   * момент уже новая, а нарисован ещё старый кадр, и разница ушла бы в отступ
   * как его собственный рост. Отрицательный отступ отбрасывается по той же
   * причине — контент не может быть ниже своих элементов, значит замер отстал
   * от раскладки.
   */
  setMeasured(height: number): void {
    // Замер одной из недавних раскладок с тем же отступом: нового в нём нет.
    // Сверенный с текущей суммой, он приписал бы отступу разницу раскладок.
    if (this.isEcho(height)) {
      this.deferred = undefined;

      return;
    }

    if (this.options.isFlushPending()) {
      this.deferred = height;

      return;
    }

    this.deferred = undefined;

    const padding = height - this.options.metrics.getTotalSize();

    // Чуть ниже суммы — не отставание, а округление: нативный слой рисует на
    // целых пикселях, а сумма оценок дробная.
    if (padding < -ROUNDING_TOLERANCE) return;

    this.padding = Math.max(0, padding);
    this.measured = true;
  }

  /** Высота слоя строк ушла в дерево: замер, пришедший следом, — о ней. */
  onPublished(size: number): void {
    if (this.published[this.published.length - 1] === size) return;

    this.published.push(size);
    if (this.published.length > PUBLISHED_HISTORY) this.published.shift();
  }

  private isEcho(height: number): boolean {
    return (
      this.measured &&
      this.published.some(
        size => Math.abs(height - size - this.padding) <= ROUNDING_TOLERANCE,
      )
    );
  }

  /**
   * Применить замер, отложенный до конца пересчёта.
   *
   * Зачем: выбросить его нельзя. Нативный слой шлёт замер только на изменение
   * высоты, и если она больше не меняется, другого не будет. Список так и не
   * узнал бы, что контент измерен, и стартовая позиция ждала бы до страховки
   * первого показа — открываясь в начале вместо сохранённого места.
   *
   * @returns true, если отложенный замер был.
   */
  applyDeferred(): boolean {
    if (this.deferred === undefined) return false;

    this.setMeasured(this.deferred);

    return true;
  }

  /**
   * Замер контента уже приходил.
   *
   * До него список знает только сумму элементов, а всё, что лежит под ними —
   * подвал и распорки, — для него ещё не существует.
   */
  hasMeasured(): boolean {
    return this.measured;
  }

  /** Полная высота контента: элементы плюс всё, что список не раскладывает. */
  get(): number {
    return this.options.metrics.getTotalSize() + this.padding;
  }
}
