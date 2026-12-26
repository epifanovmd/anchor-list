import type { IFrameHistogram } from "./frame-histogram";
import {
  DEFAULT_REFRESH_MS,
  estimateRefreshMs,
  getFrameStats,
} from "./frame-histogram";
import type { IFrameSource } from "./frame-monitor";
import { FrameLog, FrameMonitor } from "./frame-monitor";
import type {
  IListPerfWindow,
  ListPerfCounter,
  ListPerfStat,
} from "./list-perf-metrics";
import {
  createListPerfWindow,
  describeListPerfMetrics,
  mergeListPerfWindow,
  perfNow,
} from "./list-perf-metrics";
import type { IListPerfRecorder } from "./list-perf-recorder";
import { ListPerfRecorder } from "./list-perf-recorder";
import type { IListPerfReport, IListPerfSection } from "./list-perf-report";
import { formatListPerfReport } from "./list-perf-report";

/** Как часто накопленное уходит в консоль, мс. */
const FLUSH_INTERVAL_MS = 1000;
/** Дольше данные до списка не идут, мс. */
const DATA_MARK_TTL_MS = 5000;
/** Имя списка, которому его не дали. */
const DEFAULT_LIST_LABEL = "список";

/** Получатель отчёта: структурой и готовой строкой сразу. */
export type ListPerfSink = (report: IListPerfReport, text: string) => void;

const printReport: ListPerfSink = (_, text) => console.log(text);

/**
 * Замер списка: счётчики копятся, в консоль уходят пачкой раз в секунду.
 *
 * Зачем нужен: на быстром скролле поштучный лог сам становится нагрузкой и
 * меняет то, что измеряет. Здесь на событие приходится сложение числа, а строки
 * собираются раз в окно.
 *
 * Окна, в которых ни один список ничего не делал, в отчёт и в итог сессии не
 * входят: ровные кадры стоящего экрана разбавили бы ими просадки прокрутки.
 *
 * Выключенный, стоит одной проверки `enabled` на точку замера.
 */
export class ListPerf implements IListPerfRecorder {
  /** Читается на каждом вызове в ядре — проверять до вызова методов. */
  enabled = false;

  private label = "";
  private windowStartedAt = 0;
  private timer: ReturnType<typeof setInterval> | undefined;
  private readonly jsFrames: FrameLog;
  private uiFrames: FrameLog | undefined;
  /** Период экрана: самый короткий, что видели за сессию. */
  private refreshMs = Number.POSITIVE_INFINITY;
  private activeMs = 0;
  private session: IListPerfWindow = createListPerfWindow();
  private sessionLists = new Map<string, IListPerfWindow>();
  private sink: ListPerfSink = printReport;
  private dataMark: number | undefined;

  /** Кто копит числа вне JS и отдаёт их к закрытию окна. */
  private readonly collectors = new Set<() => void>();
  private readonly listeners = new Set<(enabled: boolean) => void>();
  /** Списки, что-то записавшие в текущем окне. */
  private active: ListPerfRecorder[] = [];
  /** Числа самого приложения: ни к одному списку они не относятся. */
  private readonly common: ListPerfRecorder;

  constructor(jsFrames: IFrameSource = new FrameMonitor()) {
    this.jsFrames = new FrameLog(jsFrames);
    this.common = this.createRecorder(() => undefined);
  }

  /**
   * Счёт для одного списка.
   *
   * Отдельный: два списка на экране складывались бы в одно число, и по нему не
   * узнать, который из них пуст.
   */
  createRecorder(getLabel: () => string | undefined): ListPerfRecorder {
    return new ListPerfRecorder(
      () => this.enabled,
      recorder => this.active.push(recorder),
      getLabel,
    );
  }

  /** Откуда брать кадры UI-потока; без источника в отчёте только JS. */
  setUiFrames(source: IFrameSource): void {
    this.uiFrames?.stop();
    this.uiFrames = new FrameLog(source);
    if (this.enabled) this.uiFrames.start();
  }

  /**
   * Подключить сборщика: он вызывается перед закрытием каждого окна.
   *
   * Нужен тому, что считается на UI-потоке: слать оттуда каждый кадр в JS
   * значило бы нагружать ровно то, что меряется.
   *
   * @returns функция отключения.
   */
  addCollector(collect: () => void): () => void {
    this.collectors.add(collect);

    return () => {
      this.collectors.delete(collect);
    };
  }

  /**
   * Узнавать о включении и выключении замера; о нынешнем состоянии — сразу.
   *
   * @returns функция отписки.
   */
  subscribe(listener: (enabled: boolean) => void): () => void {
    this.listeners.add(listener);
    listener(this.enabled);

    return () => {
      this.listeners.delete(listener);
    };
  }

  /** Начать сессию; `label` попадает в каждую строку лога. */
  start(label: string): void {
    if (this.enabled) this.stop();

    this.label = label;
    this.session = createListPerfWindow();
    this.sessionLists = new Map();
    this.activeMs = 0;
    this.refreshMs = Number.POSITIVE_INFINITY;
    this.windowStartedAt = perfNow();
    this.enabled = true;
    this.jsFrames.start();
    this.uiFrames?.start();
    this.timer = setInterval(() => this.flush(), FLUSH_INTERVAL_MS);
    for (const listener of this.listeners) listener(true);
  }

  /** Закрыть сессию и отдать итог за всё время. */
  stop(): void {
    if (!this.enabled) return;

    this.flush();
    this.enabled = false;
    this.jsFrames.stop();
    this.uiFrames?.stop();

    if (this.timer !== undefined) clearInterval(this.timer);
    this.timer = undefined;
    for (const listener of this.listeners) listener(false);

    this.report(this.createSessionReport("итог"));
  }

  /**
   * Куда отдавать готовый отчёт; без аргумента — снова в консоль.
   *
   * Зачем: стенду числа нужны на экране, а не в логе — на устройстве консоль
   * читать неоткуда, да и сама печать стоит кадров, которые же и меряются.
   */
  setSink(sink: ListPerfSink = printReport): void {
    this.sink = sink;
  }

  /** Накопленное за сессию по последнее закрытое окно. */
  getSnapshot(): IListPerfReport {
    return this.createSessionReport("сессия");
  }

  /** Справка по метрикам: что каждая считает и о чём говорит. */
  help(): string {
    const text = describeListPerfMetrics();

    console.log(text);

    return text;
  }

  /** Отметить своё событие: например, рендер строки внутри `memo`. */
  count(name: ListPerfCounter, amount = 1): void {
    this.common.count(name, amount);
  }

  sample(name: ListPerfStat, value: number): void {
    this.common.sample(name, value);
  }

  merge(name: ListPerfStat, count: number, sum: number, max: number): void {
    this.common.merge(name, count, sum, max);
  }

  /**
   * Данные получены: отсюда считать их путь до экрана.
   *
   * Без отметки счёт начинается там, где о данных узнаёт список, — а до этого
   * приложение успевает их разобрать, положить в стор и отрендерить экран.
   */
  markData(): void {
    if (this.enabled) this.dataMark ??= Date.now();
  }

  /** Забрать отметку; устаревшая принадлежит данным, которых список не увидел. */
  takeDataMark(): number | undefined {
    const mark = this.dataMark;

    this.dataMark = undefined;

    return mark !== undefined && Date.now() - mark < DATA_MARK_TTL_MS
      ? mark
      : undefined;
  }

  /** Закрыть окно: отдать отчёт и перенести накопленное в итог. */
  private flush(): void {
    for (const collect of this.collectors) collect();

    const now = perfNow();
    const durationMs = now - this.windowStartedAt;
    const js = this.jsFrames.take();
    const ui = this.uiFrames?.take();
    const { window, lists, isActive } = this.takeWindow();

    this.windowStartedAt = now;
    this.updateRefresh(js, ui);

    if (!isActive) return;

    this.activeMs += durationMs;
    this.jsFrames.keep(js);
    if (ui) this.uiFrames?.keep(ui);
    mergeListPerfWindow(this.session, window);
    for (const { label, window: own } of lists) {
      const kept = this.sessionLists.get(label) ?? createListPerfWindow();

      mergeListPerfWindow(kept, own);
      this.sessionLists.set(label, kept);
    }

    this.report({
      label: this.label,
      title: "окно",
      durationMs,
      frames: getFrameStats(js, this.getRefreshMs()),
      uiFrames: ui && getFrameStats(ui, this.getRefreshMs()),
      window,
      lists,
    });
  }

  /** Окна всех списков вместе и порознь. */
  private takeWindow() {
    const window = createListPerfWindow();
    const lists: IListPerfSection[] = [];
    const recorders = this.active;

    this.active = [];

    for (const recorder of recorders) {
      const own = recorder.take();

      if (!own) continue;

      mergeListPerfWindow(window, own);
      if (recorder !== this.common) {
        lists.push({ label: this.nameList(recorder, lists), window: own });
      }
    }

    return { window, lists, isActive: recorders.length > 0 };
  }

  /** Имена различны: одинаковые слились бы в итоге сессии в один список. */
  private nameList(
    recorder: ListPerfRecorder,
    named: readonly IListPerfSection[],
  ): string {
    const base = recorder.getLabel() ?? DEFAULT_LIST_LABEL;
    let label = base;

    for (let copy = 2; named.some(list => list.label === label); copy++) {
      label = `${base} ${copy}`;
    }

    return label;
  }

  /**
   * Период экрана — по тому потоку, который успевает.
   *
   * Занятый поток идёт ровно, но медленно, и сам по себе выглядел бы экраном
   * пониже частотой — без единой просадки.
   */
  private updateRefresh(js: IFrameHistogram, ui?: IFrameHistogram): void {
    this.refreshMs = Math.min(
      this.refreshMs,
      estimateRefreshMs(js) ?? Number.POSITIVE_INFINITY,
      (ui && estimateRefreshMs(ui)) ?? Number.POSITIVE_INFINITY,
    );
  }

  private getRefreshMs(): number {
    return Number.isFinite(this.refreshMs)
      ? this.refreshMs
      : DEFAULT_REFRESH_MS;
  }

  private createSessionReport(title: string): IListPerfReport {
    return {
      label: this.label,
      title,
      durationMs: this.activeMs,
      frames: getFrameStats(this.jsFrames.getSession(), this.getRefreshMs()),
      uiFrames:
        this.uiFrames &&
        getFrameStats(this.uiFrames.getSession(), this.getRefreshMs()),
      window: this.session,
      lists: Array.from(this.sessionLists, ([label, window]) => ({
        label,
        window,
      })),
    };
  }

  /** Отчёт наружу: структурой и готовой строкой сразу. */
  private report(report: IListPerfReport): void {
    this.sink(report, formatListPerfReport(report));
  }
}

/** Единственный замер на приложение: списки пишут в него, стенды включают. */
export const listPerf = new ListPerf();
