import type { IScreenJump } from "../core";
import type { IListPerfRecorder, IScreenNode } from "../perf";

/** Лента простояла столько — переход кончился, мс. */
const STILL_MS = 120;
/** Если за это время лента не тронулась, цель уже была на месте, мс. */
const START_MS = 400;
/** Дольше переход не идёт: ленту увели или строку удалили, мс. */
const TIMEOUT_MS = 4000;
/** Меньше — округление до пикселя, px. */
const TOLERANCE = 1;

/** Что нужно знать о ленте, за переходом которой следят. */
export interface IJumpWatcherOptions {
  perf: IListPerfRecorder;
  getScroll: () => number;
  getViewport: () => IScreenNode | null;
  /** Сколько низа вьюпорта занято не списком. */
  getInset: () => number;
  /** Лентой завладел пользователь: куда она встанет — его дело. */
  isInterrupted: () => boolean;
  horizontal: boolean;
}

interface ISpan {
  start: number;
  size: number;
}

/**
 * Слежение за переходом к строке до его конца.
 *
 * Зачем нужно: список сам решает, куда ехать, и по своему расчёту он доезжает
 * всегда. Здесь у нативного слоя спрашивается, где строка на самом деле, и видно
 * ли её: переход, приведший её под клавиатуру, расчёту не противоречил.
 */
export class JumpWatcher {
  private readonly options: IJumpWatcherOptions;
  private frame: number | undefined;

  constructor(options: IJumpWatcherOptions) {
    this.options = options;
  }

  /** Проследить за переходом; прежний, не доехавший, забывается. */
  watch(jump: IScreenJump): void {
    this.cancel();

    const { getScroll, isInterrupted } = this.options;
    let last = getScroll();
    let movedAt: number | undefined;

    const step = () => {
      this.frame = undefined;

      const now = Date.now();
      const scroll = getScroll();

      if (isInterrupted() || now - jump.startedAt > TIMEOUT_MS) return;

      if (Math.abs(scroll - last) > TOLERANCE / 2) {
        last = scroll;
        movedAt = now;
      }

      const isDone =
        !jump.isRiding() &&
        (movedAt === undefined
          ? now - jump.startedAt >= START_MS
          : now - movedAt >= STILL_MS);

      if (isDone) this.report(jump, movedAt ?? jump.startedAt);
      else this.frame = requestAnimationFrame(step);
    };

    this.frame = requestAnimationFrame(step);
  }

  cancel(): void {
    if (this.frame !== undefined) cancelAnimationFrame(this.frame);

    this.frame = undefined;
  }

  private report(
    { startedAt, getNode, getPlace }: IScreenJump,
    stoppedAt: number,
  ): void {
    const { perf, getInset } = this.options;
    const viewport = this.measure(this.options.getViewport());
    const row = this.measure(getNode());
    const place = getPlace();

    if (!viewport || !row || place === undefined) return;

    const start = row.start - viewport.start;
    const visible = viewport.size - getInset();
    const shown = Math.min(start + row.size, visible) - Math.max(start, 0);
    const error = Math.abs(start - place);

    perf.sample("jumpMs", stoppedAt - startedAt);
    perf.sample("jumpErrorPx", error);
    perf.sample(
      "jumpHiddenPx",
      // Строка выше экрана целиком не видна никогда: терять её нечем.
      Math.max(0, Math.min(row.size, visible) - Math.max(0, shown)),
    );
    if (error > TOLERANCE) perf.count("jumpMissed");
  }

  private measure(node: IScreenNode | null | undefined): ISpan | undefined {
    const { horizontal } = this.options;
    let span: ISpan | undefined;

    // В новой архитектуре ответ приходит до возврата из вызова.
    node?.measureInWindow((x, y, width, height) => {
      span = horizontal
        ? { start: x, size: width }
        : { start: y, size: height };
    });

    return span;
  }
}
