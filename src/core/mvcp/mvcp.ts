import {
  logMvcpCapture,
  logMvcpMiss,
  logMvcpNoAnchor,
  logMvcpShift,
  mvcpDebug,
  signed,
} from "../../debug";
import type { ListMetrics, ListStore } from "../../model";
import type { IListPerfRecorder } from "../../perf";
import { listPerf } from "../../perf";
import type { ScrollAdapterRef } from "../scroll";
import type { IAnchor } from "./anchor-picker";
import { pickAnchors, resolveAnchor } from "./anchor-picker";
import { ScrollAdjust } from "./scroll-adjust";
import { ShiftQueue } from "./shift-queue";
import type { IShiftSolution } from "./shift-solver";
import { MIN_SHIFT, solveShift } from "./shift-solver";

/** Зависимости удержания видимой позиции. */
export interface IMvcpOptions {
  /** Куда писать замер; по умолчанию — общий счёт. */
  perf?: IListPerfRecorder;
  store: ListStore;
  metrics: ListMetrics;
  adapter: ScrollAdapterRef;
  /** Смещение скролла, каким его считает список. */
  getScroll: () => number;
  getScrollLength: () => number;
  /**
   * Полная высота контента ScrollView — в тех же координатах, что и
   * {@link IMvcpOptions.getScroll}: из неё считается граница скролла, и
   * разъехавшись, они дали бы компенсацию, промахивающуюся у края контента.
   */
  getContentSize: () => number;
  /** Самый верх прокрутки в тех же координатах; без него — ноль. */
  getMinScroll?: () => number;
  /** Разрешён ли элемент как якорь восстановления. */
  shouldRestorePosition?: (index: number) => boolean;
  /**
   * Принять сдвиг раскладкой, не трогая нативное смещение.
   *
   * @returns false — принять нельзя, сдвигается сам ScrollView.
   */
  absorb?: (applied: number) => boolean;
  /** Шаг нативного сдвига; см. {@link IShiftInput.step}. */
  shiftStep?: number;
}

const NO_SHIFT = { shift: 0, applied: 0 };

/**
 * Удержание видимой позиции при изменениях выше вьюпорта.
 *
 * Зачем нужно: вставка или удаление выше вьюпорта сдвигает весь контент под
 * собой. Без компенсации подгрузка истории уводит переписку вниз на высоту
 * добавленного, а уточнение размера строки за кадром дёргает всё, что ниже.
 *
 * Как работает: перед изменением снимается якорь — {@link pickAnchors} —
 * запоминается элемент и его позиция. После пересчёта разница позиций якоря и
 * есть то, на сколько уехал контент под ним, и ровно на столько нужно подвинуть
 * скролл.
 *
 * Мерить нужно именно разницу позиций, а не расстояние якоря до кромки
 * вьюпорта. Между снятием якоря и пересчётом проходит кадр, и за этот кадр
 * пользователь успевает проскроллить: расстояние до кромки меняется вместе со
 * скроллом, и его собственное движение попало бы в компенсацию вторым разом.
 * Разница позиций от скролла не зависит вовсе.
 *
 * Сам сдвиг здесь не выполняется — см. {@link ScrollAdjust}: компенсация только
 * пишет новое положение распорки в тот же синхронный проход, что и позиции
 * контейнеров, а `contentOffset` правит нативный слой в той же транзакции.
 */
export class MaintainVisibleContentPosition {
  private readonly options: IMvcpOptions;
  private readonly perf: IListPerfRecorder;

  private readonly adjust: ScrollAdjust;
  private readonly queue = new ShiftQueue();

  /** Якоря сверху вниз: опорой станет первый переживший изменение. */
  private anchors: IAnchor[] = [];
  /** Якорь снят и ждёт восстановления. */
  private armed = false;
  /** Высота строк на момент снятия, если держится низ, а не строка. */
  private heldEnd: number | undefined;
  /** Высота строк на момент снятия опоры. */
  private sizeAtCapture = 0;
  /** Недоведённая доля точки — дожимается следующим проходом. */
  private residual = 0;

  constructor(options: IMvcpOptions) {
    this.options = options;
    this.perf = options.perf ?? listPerf;
    this.adjust = new ScrollAdjust(options.store);
  }

  /** Идёт компенсация: пороги кромок в это время проверять нельзя. */
  isSettling(): boolean {
    return this.queue.isSettling();
  }

  /**
   * Якорь снят и ждёт восстановления.
   *
   * Нужен тому, кто решает, идти ли проходу через компенсацию: снятый якорь —
   * единственный признак, что она вообще была запрошена. Само решение
   * принимается раньше, в момент снятия.
   */
  isArmed(): boolean {
    return this.armed;
  }

  /** Снятая опора — конец контента, а не строка. */
  isHoldingEnd(): boolean {
    return this.armed && this.heldEnd !== undefined;
  }

  /** Индекс опоры до изменения; -1 — опоры нет. */
  getAnchorIndex(): number {
    return this.armed ? (this.anchors[0]?.index ?? -1) : -1;
  }

  /**
   * Снять якорь перед изменением раскладки.
   *
   * Повторный вызов до восстановления игнорируется: если в одну пачку попали и
   * измерение ячейки, и смена данных, базой должна остаться раскладка до первого
   * из этих изменений.
   *
   * @param toEnd держать конец контента: лента стоит у него, и на месте должно
   * остаться последнее, а не первое на экране.
   */
  capture(_reason: string, toEnd = false): void {
    if (this.armed) {
      // Первой в пачке могла измериться посторонняя строка вверху. Если вместе с
      // ней выросла строка у конца, держать всё равно надо низ.
      if (toEnd) this.heldEnd ??= this.sizeAtCapture;

      return;
    }

    this.sizeAtCapture = this.options.metrics.getTotalSize();
    this.heldEnd = toEnd ? this.sizeAtCapture : undefined;

    this.perf.count("mvcpCapture");
    this.armed = true;
    this.anchors = [];

    const { metrics, getScroll, getScrollLength, shouldRestorePosition } =
      this.options;
    const scroll = getScroll();

    if (metrics.getCount() === 0) return;

    const pick = pickAnchors({
      metrics,
      scroll,
      scrollLength: getScrollLength(),
      shouldRestorePosition,
    });

    this.anchors = pick.anchors;

    if (mvcpDebug.enabled) {
      const anchor = pick.anchors[0];

      logMvcpCapture({
        reason: _reason,
        anchor: anchor?.index,
        position: anchor?.position,
        offset: anchor === undefined ? undefined : anchor.position - scroll,
        first: pick.firstIndex,
        skipped: pick.skippedUnmeasured,
        partial: pick.usedPartial,
        candidates: pick.anchors.length,
      });
    }
  }

  /**
   * На сколько уехал якорь по текущей раскладке.
   *
   * Якорь не расходуется — значение нужно тем, кому раскладку ещё предстоит
   * уточнить: пересчёт диапазона по предсказанному смещению не должен
   * промахнуться ровно на величину будущего сдвига.
   */
  peekShift(): number {
    return this.peek().shift;
  }

  /**
   * То же, но сколько из этого придётся сдвигать самим.
   *
   * Остальное сделает нативный слой, подтянув смещение к новому концу контента:
   * раскладке эту часть принимать нельзя, её применили бы дважды.
   */
  peekApplied(): number {
    return this.peek().applied;
  }

  private peek(): { shift: number; applied: number } {
    if (!this.armed) return NO_SHIFT;

    const resolved = this.resolve();

    if (!resolved) return NO_SHIFT;

    // Ровно то, что применит {@link restore}, вместе с округлением: разойдись
    // они на долю точки, раскладку пришлось бы считать вторым проходом.
    const scroll = this.options.getScroll();
    const { settled, applied } = this.solve(
      scroll,
      resolved.position - resolved.anchor.position,
    );

    return this.isNegligible(applied)
      ? { shift: settled - scroll, applied: 0 }
      : { shift: settled + applied - scroll, applied };
  }

  /** Опора, пережившая изменение, — строка или сам конец контента. */
  private resolve(): ReturnType<typeof resolveAnchor> {
    if (this.heldEnd === undefined) {
      return resolveAnchor(this.anchors, this.options.metrics);
    }

    return {
      anchor: { key: "", index: -1, position: this.heldEnd },
      position: this.options.metrics.getTotalSize(),
      candidate: 0,
    };
  }

  /** Меньше шага — сдвигать нечего; половина шага — запас на шум дробей. */
  private isNegligible(applied: number): boolean {
    return Math.abs(applied) < (this.options.shiftStep ?? MIN_SHIFT) / 2;
  }

  private solve(scroll: number, moved: number): IShiftSolution {
    return solveShift({
      scroll,
      moved,
      residual: this.residual,
      contentSize: this.options.getContentSize(),
      scrollLength: this.options.getScrollLength(),
      minScroll: this.options.getMinScroll?.(),
      step: this.options.shiftStep,
    });
  }

  /**
   * Отдать нативному слою сдвиг, принятый раньше раскладкой.
   *
   * @param scroll смещение, от которого он отсчитывается.
   */
  release(applied: number, scroll: number): void {
    this.adjust.add(applied);
    this.queue.push(applied, scroll);
  }

  /**
   * Компенсировать сдвиг якоря.
   *
   * @returns смещение, каким список должен считать скролл.
   */
  restore(_reason: string): number {
    const scroll = this.options.getScroll();

    if (!this.armed) return scroll;

    this.armed = false;

    const captured = this.anchors;
    const resolved = this.resolve();

    this.anchors = [];
    this.heldEnd = undefined;

    this.perf.count(_reason === "данные" ? "mvcpByData" : "mvcpBySize");

    if (captured.length === 0 && resolved === undefined) {
      this.perf.count("mvcpNoAnchor");
      logMvcpNoAnchor({
        reason: _reason,
        cause: "не снят",
        candidates: 0,
      });

      return scroll;
    }

    // Ни один из снятых якорей не пережил изменение: восстанавливать не по
    // чему, накопленный остаток сбрасывается.
    if (!resolved) {
      this.perf.count("mvcpNoAnchor");
      this.residual = 0;
      logMvcpNoAnchor({
        reason: _reason,
        cause: "не пережил",
        candidates: captured.length,
      });

      return scroll;
    }

    const { anchor, position, candidate } = resolved;

    // Первая видимая строка не пережила изменение: опорой стала запасная. Так
    // и задумано, но именно здесь компенсация опирается на другую строку.
    if (candidate > 0) this.perf.count("mvcpFallbackAnchor");

    return this.applyShift(anchor, position, scroll, _reason, candidate);
  }

  /** Расчёт и применение сдвига по выжившему якорю. */
  private applyShift(
    anchor: IAnchor,
    position: number,
    scroll: number,
    reason: string,
    candidate: number,
  ): number {
    const moved = position - anchor.position;
    const solution = this.solve(scroll, moved);

    this.residual = solution.residual;

    if (this.perf.enabled && solution.lost !== 0) {
      // Сдвиг обрезан границей контента: на экране это прыжок «не до конца».
      this.perf.count("mvcpClamped");
      this.perf.sample("mvcpLostPx", Math.abs(solution.lost));
    }

    if (this.isNegligible(solution.applied)) {
      this.reportMiss(anchor, position, scroll, solution.settled);
      this.reportShift(reason, anchor, candidate, moved, 0, solution.lost);

      return solution.settled;
    }

    if (!this.options.absorb?.(solution.applied)) {
      this.release(solution.applied, solution.settled);
    }

    const next = solution.settled + solution.applied;

    this.reportMiss(anchor, position, scroll, next);
    this.reportShift(
      reason,
      anchor,
      candidate,
      moved,
      solution.applied,
      solution.lost,
    );

    return next;
  }

  /**
   * Что компенсация сделала на этом проходе — для диагностики.
   *
   * `moved` — на сколько уехал якорь, `applied` — сколько из этого доехало до
   * смещения. Расхождение между ними и есть та величина, на которую дёрнется
   * картинка.
   */
  private reportShift(
    reason: string,
    anchor: IAnchor,
    candidate: number,
    moved: number,
    applied: number,
    lost: number,
  ): void {
    logMvcpShift({
      anchor: anchor.index,
      reason,
      candidate,
      moved: signed(moved),
      applied: signed(applied),
      lost,
      residual: this.residual,
    });
  }

  /**
   * Осталась ли опорная строка на своём месте экрана.
   *
   * Проверяется то самое, ради чего компенсация и существует: расстояние от
   * якоря до верхней кромки до изменения и после. Расхождение здесь означает,
   * что ошиблась сама компенсация; его отсутствие при видимом прыжке — что
   * держали не ту строку или сдвиг не доехал до нативного слоя.
   */
  private reportMiss(
    anchor: IAnchor,
    position: number,
    scroll: number,
    next: number,
  ): void {
    if (!this.perf.enabled && !mvcpDebug.enabled) return;

    const before = anchor.position - scroll;
    const after = position - next;
    const error = Math.abs(after - before);

    this.perf.sample("mvcpErrorPx", error);

    if (error >= 1) this.perf.count("mvcpMissed");

    // Расстояние опорной строки до верхней кромки до изменения и после. Оно и
    // есть то, что видно глазом: разошлось — строка уехала под пальцем.
    if (error >= 1) {
      logMvcpMiss({
        anchor: anchor.index,
        before,
        after,
        error,
      });
    }
  }

  /** Событие скролла отправлено до применения сдвига — его нужно отбросить. */
  isStaleScroll(offset: number): boolean {
    return this.queue.isStale(offset);
  }

  /** Сколько своего сдвига принесли события скролла с прошлого вопроса. */
  takeConfirmedShift(): number {
    return this.queue.takeConfirmed();
  }

  /** Сброс состояния: применённая компенсация остаётся, ожидания снимаются. */
  reset(): void {
    this.armed = false;
    this.anchors = [];
    this.heldEnd = undefined;
    this.residual = 0;
    this.queue.clear();
  }
}
