import type { IFrameHistogram } from "./frame-histogram";
import {
  addFrame,
  createFrameHistogram,
  mergeFrames,
  subtractFrames,
} from "./frame-histogram";
import { perfNow } from "./list-perf-metrics";

/**
 * Поток, чьи кадры считаются.
 *
 * Отдаёт накопленное с начала счёта, а не «с прошлого раза»: обнуление ушло бы
 * на UI-поток сообщением, и кадры, прошедшие по дороге, терялись бы.
 */
export interface IFrameSource {
  start: () => void;
  stop: () => void;
  read: () => IFrameHistogram;
}

/**
 * Кадры JS-потока.
 *
 * Зачем нужны: виртуализация считается в JS, и её цена видна именно как
 * растянутые кадры. Число сравнимо между любыми списками — оно не зависит от
 * их устройства.
 */
export class FrameMonitor implements IFrameSource {
  private running = false;
  private last = 0;
  private histogram = createFrameHistogram();

  /** Начать счёт кадров; повторный вызов ничего не меняет. */
  start(): void {
    if (this.running) return;

    this.running = true;
    this.last = perfNow();
    requestAnimationFrame(this.tick);
  }

  /** Прекратить счёт: обход кадров больше не планируется. */
  stop(): void {
    this.running = false;
  }

  read(): IFrameHistogram {
    // Копией: распределение дополняется на месте.
    return mergeFrames(this.histogram, createFrameHistogram());
  }

  private tick = (): void => {
    if (!this.running) return;

    const time = perfNow();

    this.histogram = addFrame(this.histogram, time - this.last);
    this.last = time;

    requestAnimationFrame(this.tick);
  };
}

/** Кадры одного потока по окнам и за сессию. */
export class FrameLog {
  private readonly source: IFrameSource;
  private seen = createFrameHistogram();
  private session = createFrameHistogram();

  constructor(source: IFrameSource) {
    this.source = source;
  }

  start(): void {
    this.session = createFrameHistogram();
    this.seen = this.source.read();
    this.source.start();
  }

  stop(): void {
    this.source.stop();
  }

  /** Кадры с прошлого вызова. */
  take(): IFrameHistogram {
    const current = this.source.read();
    const window = subtractFrames(current, this.seen);

    this.seen = current;

    return window;
  }

  /** Окно прошло не впустую: его кадры входят в итог. */
  keep(window: IFrameHistogram): void {
    this.session = mergeFrames(this.session, window);
  }

  getSession(): IFrameHistogram {
    return this.session;
  }
}
