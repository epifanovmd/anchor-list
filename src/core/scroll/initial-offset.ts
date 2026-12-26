import type { ListMetrics } from "../../model";

/**
 * Просимое смещение в целых точках.
 *
 * Позиции строк дробные — замеры приходят в долях точки, — а нативный слой
 * кладёт смещение на пиксель устройства. Просить дробное значит вставать рядом
 * с целью, а не в ней, и всегда в одну сторону: дробь у позиции одна и та же на
 * каждом открытии. Снимок позиции запоминает этот промах, следующее открытие
 * берёт снимок за цель — и стартовая позиция уползает открытие за открытием.
 * Целая точка лежит на сетке любой плотности, так что список встаёт ровно там,
 * где просили.
 *
 * Верхняя граница округляется вниз: у конца контента просить больше, чем
 * нативный слой отдаст, значит не доехать никогда.
 */
const toWholePoints = (offset: number, maxScroll: number): number =>
  Math.max(0, Math.min(Math.round(offset), Math.floor(maxScroll)));

import type { AnchorListInitialScroll } from "../../types";

/**
 * Стартовая позиция в том виде, в каком её доводит ядро: снимок `anchor`
 * переводится в `key` или `end` ещё при разборе пропов.
 */
export type AnchorListResolvedInitialScroll = Exclude<
  AnchorListInitialScroll,
  { type: "anchor" }
>;
import { getItemScrollOffset } from "./item-offset";

/**
 * Из чего сложилась цель на этом кадре.
 *
 * Ровно те величины, что печатает канал `initial`: смысл каждой подписан там.
 * Снимаются здесь, потому что только тут видно, по каким метрикам цель
 * посчиталась, — по экрану этого не сказать.
 */
export interface IInitialTargetDescription {
  target: string;
  key: string | undefined;
  index: number | undefined;
  position: number | undefined;
  size: number | undefined;
  viewOffset: number | undefined;
  count: number;
  content: number;
  measured: boolean;
  origin: number;
  viewport: number;
  revision: number;
}

/** Зависимости расчёта стартовой позиции. */
export interface IInitialOffsetOptions {
  metrics: ListMetrics;
  getTarget: () => AnchorListResolvedInitialScroll | undefined;
  getScrollLength: () => number;
  /** Сколько низа вьюпорта занято не списком. */
  getInsetEnd: () => number;
  /** Полная высота контента, включая шапку, подвал и распорки. */
  getContentSize: () => number;
  /** Смещение начала элементов в координатах контента — высота шапки. */
  getContentOrigin: () => number;
  /** Замер высоты контента уже приходил. */
  isContentMeasured: () => boolean;
  /**
   * Счётчик изменений раскладки: растёт от каждого применённого замера и от
   * смены данных.
   */
  getLayoutRevision: () => number;
  /** Запас отрисовки, который должен быть готов к первому движению. */
  getDrawDistance: () => number;
}

/**
 * Вычисление стартовой позиции скролла.
 *
 * Зачем нужно: `initialScroll` задаётся элементом, концом списка или прямым
 * смещением, а нативному слою нужно одно число. Все три случая сводятся здесь.
 *
 * Какую проблему решает: до измерения ячеек размеры оценочные, поэтому цель
 * уезжает от кадра к кадру. {@link isSettled} отвечает на вопрос «цель
 * перестала двигаться» — по нему начальный скролл понимает, что доводить
 * позицию больше не нужно, и список можно показывать.
 */
export class InitialOffsetResolver {
  private readonly options: IInitialOffsetOptions;

  /** Цель прошлой проверки — по ней видно, что позиция устаканилась. */
  private lastOffset: number | undefined;

  /** Раскладка на момент прошлой проверки. */
  private lastRevision: number | undefined;

  constructor(options: IInitialOffsetOptions) {
    this.options = options;
  }

  /**
   * Из чего сложилась цель на этом кадре — для диагностики.
   *
   * Значения снимаются здесь, а не в вызывающем: только тут видно, по каким
   * метрикам цель посчиталась, а по экрану этого не сказать.
   */
  describe(): IInitialTargetDescription {
    const target = this.options.getTarget();
    const index = this.resolveTargetIndex();

    return {
      target: target?.type ?? "—",
      key: target?.type === "key" ? target.key : undefined,
      index,
      position:
        index === undefined
          ? undefined
          : this.options.metrics.getPosition(index),
      size:
        index === undefined ? undefined : this.options.metrics.getSize(index),
      viewOffset:
        target?.type === "index" || target?.type === "key"
          ? target.viewOffset
          : undefined,
      count: this.options.metrics.getCount(),
      content: this.options.getContentSize(),
      measured: this.options.isContentMeasured(),
      origin: this.options.getContentOrigin(),
      viewport: this.options.getScrollLength(),
      revision: this.options.getLayoutRevision(),
    };
  }

  /** Смещение стартовой позиции; `undefined` — вьюпорт ещё не измерен. */
  resolve(): number | undefined {
    const {
      metrics,
      getTarget,
      getScrollLength,
      getContentSize,
      getContentOrigin,
    } = this.options;
    const target = getTarget();
    const scrollLength = getScrollLength();

    if (!target || scrollLength === 0) return undefined;

    // Пока замера контента нет, нативный слой разложил только начало списка и
    // обрезает по нему любой запрос скролла: цель вглубь сходится к нулю.
    // Отдать её сейчас — потратить попытку доводки на скролл, которого не
    // будет, и «устаканиться» на нём же. Замер придёт первыми кадрами, и
    // попытка повторится уже по нему.
    if (!this.options.isContentMeasured()) return undefined;

    const maxScroll = Math.max(0, getContentSize() - scrollLength);

    if (target.type === "offset") {
      return toWholePoints(target.offset, maxScroll);
    }

    // Конец контента, а не конец элементов: под ними лежит распорка под панель
    // ввода, и по сумме элементов список открывался бы с последней строкой под
    // самой панелью.
    if (target.type === "end") {
      return toWholePoints(maxScroll, maxScroll);
    }

    const index = this.resolveTargetIndex();

    if (index === undefined) return undefined;

    return toWholePoints(
      getItemScrollOffset({
        position: metrics.getPosition(index),
        size: metrics.getSize(index),
        scrollLength,
        insetEnd: this.options.getInsetEnd(),
        viewPosition: target.viewPosition,
        viewOffset: target.viewOffset,
        origin: getContentOrigin(),
      }),
      maxScroll,
    );
  }

  /**
   * Цель названа ключом, а строки с таким ключом в данных нет.
   *
   * Ждать её нечего: снимок позиции пережил удаление строки, и список должен
   * открыться как без стартовой позиции — сразу, а не по страховке первого
   * показа. Пустые данные — другой случай: они ещё не загрузились, и ключ
   * вполне может прийти со страницей. Индекс вне данных сюда не относится:
   * он ждёт, как и раньше.
   */
  isTargetMissing(): boolean {
    const target = this.options.getTarget();

    if (target?.type !== "key") return false;

    const { metrics } = this.options;

    return (
      metrics.getCount() > 0 && metrics.getIndexByKey(target.key) === undefined
    );
  }

  /**
   * Индекс целевой строки; `undefined` — цель не строка или строки нет.
   *
   * Ключ переводится в индекс здесь и каждый раз заново: между попытками
   * доводки данные могли пополниться сверху, и та же строка лежит уже на
   * другом индексе.
   */
  private resolveTargetIndex(): number | undefined {
    const target = this.options.getTarget();
    const { metrics } = this.options;

    if (target?.type === "key") return metrics.getIndexByKey(target.key);
    if (target?.type !== "index") return undefined;

    return target.index < 0 || target.index >= metrics.getCount()
      ? undefined
      : target.index;
  }

  /**
   * Цель перестала уезжать между кадрами — размеры устаканились.
   *
   * Побочный эффект намеренный: каждая проверка запоминает текущую цель, и
   * следующая сравнивается уже с ней.
   */
  isSettled(): boolean {
    const offset = this.resolve();
    const revision = this.options.getLayoutRevision();
    // Совпавшая цель сама по себе ничего не значит: замер применяется к
    // метрикам сразу, а до цели доходит следующим кадром. Два одинаковых
    // ответа между двумя замерами — это не «позиция устаканилась», а «мы
    // спросили дважды внутри одного кадра». Список, сдавшийся здесь,
    // открывается по оценкам, а приехавшие следом замеры сдвигают контент уже
    // на глазах у пользователя.
    // Сравнение точное: смещение просится целыми точками, и дробное движение
    // метрик до этого сравнения не доходит — см. toWholePoints.
    const settled =
      offset !== undefined &&
      offset === this.lastOffset &&
      revision === this.lastRevision &&
      this.isTargetRangeMeasured();

    this.lastOffset = offset;
    this.lastRevision = revision;

    return settled;
  }

  /**
   * Строки, которые окажутся на экране после доводки, уже измерены.
   *
   * Зачем нужно: строка меряется только после того, как отрисована, а отрисована
   * она будет там, куда доводка отвела скролл. До этого момента совпадение
   * целей между кадрами говорит лишь о том, что список ничего не узнал, —
   * сдаться здесь значит показать список по оценкам, а приехавшие следом замеры
   * переложат ровно те строки, на которые пользователь смотрит.
   *
   * Что считается «окажется на экране»: фактическое окно рассчитанного offset
   * плюс запас отрисовки с обеих сторон. Поэтому нижнее выравнивание проверяет
   * строки перед целью, а прямой offset — строки в названных им координатах.
   * Строки с объявленным размером измеренными уже считаются.
   */
  private isTargetRangeMeasured(): boolean {
    const {
      metrics,
      getTarget,
      getScrollLength,
      getContentOrigin,
      getDrawDistance,
    } = this.options;
    const target = getTarget();
    const count = metrics.getCount();

    if (!target || count === 0) return true;

    const scrollLength = getScrollLength();
    const offset = this.resolve();

    if (offset === undefined) return false;

    // Проверяется фактическое окно в координатах элементов. Идти от целевого
    // индекса вперёд нельзя: при viewPosition=1 экран лежит перед ним, а прямой
    // offset вообще не называет индекс. Поправка на шапку переводит нативное
    // смещение в те же координаты, в которых лежат позиции метрик.
    const origin = getContentOrigin();
    const drawDistance = Math.max(0, getDrawDistance());
    const viewportStart = Math.max(0, offset - origin - drawDistance);
    const viewportEnd = Math.min(
      metrics.getTotalSize(),
      Math.max(0, offset + scrollLength - origin + drawDistance),
    );

    if (viewportEnd <= viewportStart) return true;

    const from = metrics.findIndexAtOffset(viewportStart);

    for (let index = from; index < count; index++) {
      const position = metrics.getPosition(index);

      if (position >= viewportEnd) break;

      const key = metrics.getKey(index);

      if (key === undefined || !metrics.hasMeasured(key)) return false;
    }

    return true;
  }
}
