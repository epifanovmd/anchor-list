import type {
  IListPerfWindow,
  ListPerfCounter,
  ListPerfStat,
} from "./list-perf-metrics";
import { createListPerfWindow } from "./list-perf-metrics";

/** Куда список пишет свои числа. */
export interface IListPerfRecorder {
  /** Замер идёт. Проверять до того, как считать что-то ради него. */
  readonly enabled: boolean;
  /** Отметить событие; вызов при выключенном замере ничего не стоит. */
  count: (name: ListPerfCounter, amount?: number) => void;
  /** Добавить величину: в отчёт пойдут среднее и максимум. */
  sample: (name: ListPerfStat, value: number) => void;
  /** Добавить накопленную на стороне величину: число, сумму и максимум. */
  merge: (name: ListPerfStat, count: number, sum: number, max: number) => void;
}

/** Числа одного списка за текущее окно. */
export class ListPerfRecorder implements IListPerfRecorder {
  private readonly isEnabled: () => boolean;
  private readonly onFirstWrite: (recorder: ListPerfRecorder) => void;
  /** Имя списка в отчёте. */
  readonly getLabel: () => string | undefined;
  private window: IListPerfWindow | undefined;

  constructor(
    isEnabled: () => boolean,
    onFirstWrite: (recorder: ListPerfRecorder) => void,
    getLabel: () => string | undefined,
  ) {
    this.isEnabled = isEnabled;
    this.onFirstWrite = onFirstWrite;
    this.getLabel = getLabel;
  }

  get enabled(): boolean {
    return this.isEnabled();
  }

  count(name: ListPerfCounter, amount = 1): void {
    if (!this.enabled) return;

    this.open().counters[name] += amount;
  }

  sample(name: ListPerfStat, value: number): void {
    this.merge(name, 1, value, value);
  }

  merge(name: ListPerfStat, count: number, sum: number, max: number): void {
    if (!this.enabled || count === 0) return;

    const stat = this.open().stats[name];

    stat.count += count;
    stat.sum += sum;
    stat.max = Math.max(stat.max, max);
  }

  /** Забрать окно; `undefined` — за него ничего не произошло. */
  take(): IListPerfWindow | undefined {
    const { window } = this;

    this.window = undefined;

    return window;
  }

  /**
   * Окно заводится первой записью: размонтированный список молчит, и отписывать
   * его отдельно не нужно.
   */
  private open(): IListPerfWindow {
    if (!this.window) {
      this.window = createListPerfWindow();
      this.onFirstWrite(this);
    }

    return this.window;
  }
}
