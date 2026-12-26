import type { ContainerPool, ListMetrics } from "../../model";
import type { IListCoverage, IPaintMarks, IScreenNode } from "../../perf";
import { mergeSegments } from "../../perf";
import { EDGE_TOLERANCE } from "../mvcp";

/** Столько лента должна простоять, чтобы выбрать, за какой строкой следить, мс. */
const TRACK_DELAY_MS = 150;

/**
 * Строка, по месту которой видно, дёрнулась ли лента.
 *
 * Место — это верх. Низ растущей строки известен раньше, чем открыт: она
 * раскрывается плавно, а её содержимое уже полной высоты, и каждая новая строка
 * ответа выглядела бы рывком.
 */
export interface ITrackedRow {
  /** Контейнер, в котором она нарисована. */
  id: number;
  key: string;
  /**
   * Ехать строке незачем: любое её смещение пользователь увидит как сдвиг.
   *
   * Настройки удержания здесь ни при чём: сдвиг при выключенном — тоже сдвиг.
   */
  isHeld: boolean;
  /** Номер повода: с новым начинается новое движение. */
  epoch: number;
}

/** Переход к строке, за которым надо проследить до конца. */
export interface IScreenJump {
  startedAt: number;
  getNode: () => IScreenNode | undefined;
  /**
   * Где строке положено встать, от начала вьюпорта; `undefined` — её уже нет.
   *
   * Читается в конце: по дороге строки измеряются, и место уточняется.
   */
  getPlace: () => number | undefined;
  /**
   * Переход ещё идёт, даже если лента стоит.
   *
   * К далёкой строке список сначала прыгает поближе и меряет путь, а едет потом.
   */
  isRiding: () => boolean;
}

/** Кому отдавать увиденное; на той стороне — UI-поток. */
export interface IScreenProbeListener {
  onCoverage: (coverage: IListCoverage) => void;
  onPaint: (marks: IPaintMarks) => void;
  /** `undefined` — следить не за чем. */
  onTrack: (row: ITrackedRow | undefined, node?: IScreenNode) => void;
  onJump: (jump: IScreenJump) => void;
}

/** Что пробе нужно знать о списке. */
export interface IScreenProbeOptions {
  metrics: ListMetrics;
  pool: ContainerPool;
  /** Начало строк в координатах контента. */
  getContentOrigin: () => number;
  /** Смещение в координатах строк. */
  getScroll: () => number;
  /** Видимая часть вьюпорта: без поля ввода и клавиатуры. */
  getVisibleLength: () => number;
  /** Замеры накоплены и ещё не разложены. */
  isLayoutPending: () => boolean;
  isRevealed: () => boolean;
  /** Палец или инерция: лентой распоряжается пользователь. */
  isTouching: () => boolean;
  /** Лента прилипла к концу и едет за ним по замыслу. */
  isFollowingEnd: () => boolean;
  /** Строку двигает прилипание, а не раскладка. */
  isSticky: (index: number) => boolean;
  /** Откуда вести отсчёт смены данных; без отметки приложения — от неё самой. */
  takeDataMark: () => number | undefined;
}

/**
 * Что список нарисовал — для замера.
 *
 * Зачем отдельно от ядра: ядро знает, что собиралось показать, а замеру нужно
 * то, что показано. Отсюда на UI-поток уходят закрытые строками отрезки, строка,
 * за которой следить, и моменты, от которых считать путь до экрана.
 *
 * Работает, только пока идёт замер.
 */
export class ScreenProbe {
  private readonly options: IScreenProbeOptions;
  private listener: IScreenProbeListener | undefined;
  /** Сколько раз раскладка прошла и по какую из них экран уже доложен. */
  private layouts = 0;
  private isScheduled = false;
  private readonly createdAt = Date.now();
  /** Моменты, которых экран ещё не догнал. */
  private openedAt: number | undefined;
  private changedAt: number | undefined;
  /** Раскладка новых данных уже была: до неё на экране ещё прежние. */
  private isChangeLaidOut = false;
  private tracked: ITrackedRow | undefined;
  private trackTimer: ReturnType<typeof setTimeout> | undefined;
  private epoch = 0;
  private readonly nodes = new Map<number, IScreenNode>();

  constructor(options: IScreenProbeOptions) {
    this.options = options;
  }

  setListener(listener: IScreenProbeListener | undefined): void {
    this.listener = listener;
    if (listener === undefined) this.reset();
    // Стоящий список сам о себе не напомнит, а замер включают и посреди жизни.
    else this.onLayout();
  }

  /** Узел содержимого контейнера; возвращает функцию, забывающую его. */
  addNode(id: number, node: IScreenNode): () => void {
    this.nodes.set(id, node);

    return () => {
      // Содержимое могло уже смениться: новое встаёт раньше, чем уходит прежнее.
      if (this.nodes.get(id) === node) this.nodes.delete(id);
    };
  }

  /** Список переходит к строке. */
  onJump(
    key: string,
    { getPlace, isRiding }: Pick<IScreenJump, "getPlace" | "isRiding">,
  ): void {
    this.listener?.onJump({
      getNode: () => {
        const id = this.options.pool.getContainerByKey(key);

        return id === undefined ? undefined : this.nodes.get(id);
      },
      getPlace,
      isRiding,
      startedAt: Date.now(),
    });
  }

  /** Список впервые показан. */
  onReveal(): void {
    if (this.listener) this.openedAt = this.createdAt;
  }

  /** Пришли новые данные. До раскладки: движение от них обязано начаться позже. */
  onDataChange(): void {
    if (!this.listener) return;

    // Прежние ещё не показаны — считается от них: пользователь ждёт с тех пор.
    const markedAt = this.options.takeDataMark();

    this.changedAt ??= markedAt ?? Date.now();
    this.isChangeLaidOut = false;
    // Строке, обязанной стоять, новые данные двигаться не разрешают.
    if (this.tracked && !this.tracked.isHeld) this.startMotion();
  }

  /** Лента едет, куда попросило приложение: прежнее движение на этом кончилось. */
  onCommand(): void {
    if (this.listener) this.startMotion();
  }

  private startMotion(): void {
    this.epoch++;
    if (this.tracked) this.track({ ...this.tracked, epoch: this.epoch });
  }

  /**
   * Раскладка прошла.
   *
   * Дальше — микрозадачей, а не сразу: сигналы прохода React применяет своей
   * микрозадачей, поставленной раньше этой, — и только после неё строки
   * закоммичены. Отдать их сейчас значило бы мерить намерение.
   */
  onLayout(): void {
    if (!this.listener) return;

    this.layouts++;
    this.isChangeLaidOut = true;
    if (!this.isScheduled) this.scheduleReport();
  }

  /**
   * Раскладка, прошедшая в той же задаче позже, коммитится своей микрозадачей —
   * после этой. Тогда — ещё один круг: доложить надо о ней.
   */
  private scheduleReport(): void {
    const { layouts } = this;

    this.isScheduled = true;
    queueMicrotask(() => {
      if (layouts !== this.layouts) {
        this.scheduleReport();

        return;
      }

      this.isScheduled = false;
      if (!this.listener) return;

      const marks = this.takeMarks();

      this.listener.onCoverage(this.getCoverage());
      if (marks) this.listener.onPaint(marks);
      this.updateTracked();
    });
  }

  /** Список размонтирован или замер выключен. */
  reset(): void {
    clearTimeout(this.trackTimer);
    this.trackTimer = undefined;
    this.tracked = undefined;
    this.openedAt = undefined;
    this.changedAt = undefined;
  }

  private getCoverage(): IListCoverage {
    const { metrics, pool } = this.options;
    const origin = this.options.getContentOrigin();
    const rows: { start: number; end: number }[] = [];

    for (let id = 0; id < pool.getCount(); id++) {
      const key = pool.getBinding(id)?.key;
      const index = key === undefined ? undefined : metrics.getIndexByKey(key);

      if (key === undefined || index === undefined) continue;
      // Ждущая замера строка уведена за пределы контента.
      if (metrics.isPending(key)) continue;

      const position = origin + metrics.getPosition(index);

      rows.push({
        // Зазор перед строкой — пустота по замыслу, а не дыра.
        start: position - metrics.getGap(index),
        end: position + metrics.getSize(index),
      });
    }

    rows.sort((a, b) => a.start - b.start);

    return {
      segments: mergeSegments(rows),
      start: origin,
      end: origin + metrics.getTotalSize(),
    };
  }

  /** Моменты, которые этот коммит довёл до экрана. */
  private takeMarks(): IPaintMarks | undefined {
    const { openedAt, changedAt } = this;

    if (openedAt === undefined && changedAt === undefined) return undefined;
    if (changedAt !== undefined && !this.isChangeLaidOut) return undefined;
    if (!this.options.isRevealed() || !this.isViewportSettled()) {
      return undefined;
    }

    this.openedAt = undefined;
    this.changedAt = undefined;

    return { changedAt, openedAt };
  }

  /**
   * Всё, что видно, нарисовано и измерено.
   *
   * Строка, ждущая замера, места не занимает, и лежит она на самой границе:
   * новое сообщение у конца иначе считалось бы показанным до того, как появилось.
   */
  private isViewportSettled(): boolean {
    const { metrics, pool, isLayoutPending } = this.options;

    if (isLayoutPending()) return false;

    const top = this.options.getScroll();
    const bottom = top + this.options.getVisibleLength();

    for (
      let index = this.findFirstVisible(top);
      index < metrics.getCount() && metrics.getPosition(index) <= bottom;
      index++
    ) {
      const key = metrics.getKey(index);

      if (key === undefined || !metrics.hasMeasured(key)) return false;
      // Строка ровно за границей закрывать вьюпорт не обязана.
      if (
        metrics.getPosition(index) < bottom &&
        pool.getContainerByKey(key) === undefined
      ) {
        return false;
      }
    }

    return true;
  }

  /** Первая видимая строка — вместе с ждущими замера прямо над ней. */
  private findFirstVisible(top: number): number {
    const { metrics } = this.options;
    let index = metrics.findIndexAtOffset(Math.max(0, top));

    while (index > 0 && metrics.isPending(metrics.getKey(index - 1)!)) index--;

    return index;
  }

  /**
   * Не потерялась ли строка и не пора ли выбрать другую.
   *
   * Новая выбирается только в покое: посреди изменения первой видимой оказалась
   * бы уже сдвинутая.
   */
  private updateTracked(): void {
    const { tracked } = this;

    if (
      tracked &&
      (this.options.isTouching() ||
        this.options.pool.getContainerByKey(tracked.key) !== tracked.id)
    ) {
      this.track(undefined);
    }

    clearTimeout(this.trackTimer);
    this.trackTimer = setTimeout(() => {
      if (!this.options.isTouching()) this.track(this.pickTracked());
    }, TRACK_DELAY_MS);
  }

  private track(row: ITrackedRow | undefined): void {
    this.tracked = row;
    this.listener?.onTrack(row, row && this.nodes.get(row.id));
  }

  /**
   * За какой строкой следить.
   *
   * Обычно — за первой видимой целиком: за неё список и держится, а строки ниже
   * вставка раздвигает законно. У конца держится низ ленты, и следить надо за
   * последней: прежние от нового сообщения едут вверх.
   */
  private pickTracked(): ITrackedRow | undefined {
    const { metrics } = this.options;
    const isEnd = this.options.isFollowingEnd();
    const top = this.options.getScroll();
    const bottom = top + this.options.getVisibleLength();
    let picked: ITrackedRow | undefined;

    for (
      let index = metrics.findIndexAtOffset(Math.max(0, top));
      index < metrics.getCount() && metrics.getPosition(index) < bottom;
      index++
    ) {
      const row = this.createTracked(index, isEnd);

      if (!row) continue;
      if (isEnd) picked = row;
      else if (metrics.getPosition(index) >= top - EDGE_TOLERANCE) return row;
    }

    return picked;
  }

  private createTracked(
    index: number,
    isEnd: boolean,
  ): ITrackedRow | undefined {
    const { metrics, pool } = this.options;
    const key = metrics.getKey(index);
    const id = key === undefined ? undefined : pool.getContainerByKey(key);

    if (key === undefined || id === undefined) return undefined;
    if (metrics.isPending(key) || this.options.isSticky(index)) {
      return undefined;
    }

    return {
      epoch: this.epoch,
      id,
      isHeld: !isEnd,
      key,
    };
  }
}
