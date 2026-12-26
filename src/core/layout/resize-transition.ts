import type { ContainerPool, ListMetrics, ListStore } from "../../model";
import { POSITION_OUT_OF_VIEW } from "../../model";
import { MEASURE_OFFSCREEN } from "./container-placement";

/** Ниже этого сдвига место считается прежним, px. */
const SAME_PLACE = 0.01;
/** Меньший сдвиг не стоит перехода: это округление позиций, px. */
const MIN_MOVE = 1;

/** Зависимости плавного изменения размера. */
export interface IResizeTransitionOptions {
  store: ListStore;
  metrics: ListMetrics;
  pool: ContainerPool;
  /** Сколько длится переход, мс; 0 — выключен. */
  getDuration: () => number;
  /** Строки, видимые прямо сейчас: их нельзя отбирать до конца перехода. */
  getVisibleKeys: () => string[];
  /** Переход кончился — подрезку и удержанные строки пора снять. */
  onSettled: () => void;
}

/** Где строка стояла на экране до изменения. */
interface IPlace {
  index: number;
  /** Место относительно экрана с точностью до собственного скролла. */
  place: number;
}

/**
 * Плавное изменение размера строк.
 *
 * Зачем нужно: выросшее сообщение раздвигает ленту скачком. Анимировать высоту
 * внутри ячейки — значит гнать каждый кадр через замер, JS и раскладку: соседи
 * отстают, а всё, что опирается на раскладку, считает по промежуточным высотам.
 *
 * Как устроено: раскладка сразу итоговая — и удержание позиции, и прилипание, и
 * пороги видят её обычным образом. А каждой строке, сменившей место на экране,
 * публикуется поправка, с которой она стоит ровно там же, где стояла. Слой
 * отрисовки прибавляет поправку в том же коммите, что и новую позицию, —
 * картинка в этот момент не меняется вовсе, — и сводит её на нет на UI-потоке.
 *
 * Поправки накапливаются и к нулю не возвращаются: гасит их встречный сдвиг в
 * слое отрисовки. Сброс потребовал бы изменить обе половины в одном кадре, а
 * они приходят из разных потоков, — и новая порция текста посреди перехода
 * дёргала бы строку. Накопленной же паре всё равно, доехал ли прошлый переход.
 *
 * Скролл пользователя в сравнение не входит: место берётся по позиции и
 * собственной компенсации списка, иначе движение пальца попало бы в анимацию.
 */
export class ResizeTransition {
  private readonly options: IResizeTransitionOptions;
  /** Места до изменения; undefined — переход не начат. */
  private before: Map<string, IPlace> | undefined;
  /** На сколько изменился размер каждой, ещё не опубликованный. */
  private readonly grown = new Map<string, number>();
  /** Строки, которые обязаны остаться смонтированными, пока едут. */
  private kept: string[] = [];
  private keptBefore: string[] = [];
  private readonly revealing = new Set<string>();
  private timer: ReturnType<typeof setTimeout> | undefined;

  constructor(options: IResizeTransitionOptions) {
    this.options = options;
  }

  /** Места сняты и ждут новой раскладки. */
  isArmed(): boolean {
    return this.before !== undefined;
  }

  /** Строка открывается до нового размера — содержимое подрезано. */
  isRevealing(key: string): boolean {
    return this.revealing.has(key);
  }

  /** Индексы строк, которым контейнеры нужны до конца перехода. */
  getKeptIndices(): number[] {
    const indices: number[] = [];

    for (const key of this.kept) {
      const index = this.options.metrics.getIndexByKey(key);

      if (index !== undefined) indices.push(index);
    }

    return indices;
  }

  /** Запомнить, где строки стоят сейчас: раскладка вот-вот сменится. */
  captureLayout(): void {
    if (this.before !== undefined) return;

    this.before = this.getPlaces();
    this.keptBefore = this.kept;
    // Уже для ближайшей раскладки: она и отобрала бы контейнеры у тех, кого
    // выталкивает за экран. Набор пополняется, а не заменяется: строка, уезжающая
    // с прошлой порции, ещё в кадре.
    this.kept = [...new Set([...this.kept, ...this.options.getVisibleKeys()])];
  }

  /**
   * Запомнить изменение размера — до того, как оно применено.
   *
   * @param delta на сколько изменится размер.
   */
  capture(key: string, delta: number): void {
    this.captureLayout();

    this.grown.set(key, (this.grown.get(key) ?? 0) + delta);
    // Сжавшаяся строка уже показывает короткое содержимое: резать нечего, а окно,
    // доезжающее снизу, срезало бы ей верх.
    if (delta > 0) this.revealing.add(key);
    else this.revealing.delete(key);
  }

  /**
   * Опубликовать поправки: новая раскладка уже разложена по контейнерам.
   *
   * @param clamped на сколько нативный слой сдвинет смещение сам: контент стал
   * короче, и лента упёрлась в его новый конец.
   */
  apply(clamped = 0): void {
    const { before } = this;

    if (before === undefined) return;

    const { store, pool } = this.options;
    const after = this.getPlaces();
    const moves = [...after]
      .filter(([key]) => before.has(key))
      .map(([key, { index, place }]) => ({
        index,
        moved: place - before.get(key)!.place - clamped,
      }))
      .sort((a, b) => a.index - b.index);

    this.before = undefined;

    // Ни одна строка с места не сдвинулась: пришла история или сообщение в
    // конец. Держать нечего — у них своё движение.
    if (
      this.grown.size === 0 &&
      moves.every(({ moved }) => Math.abs(moved) < MIN_MOVE)
    ) {
      this.kept = this.keptBefore;

      return;
    }

    for (const [key, { index }] of after) {
      const id = pool.getContainerByKey(key)!;
      const moved = this.getMove(moves, index);

      if (Math.abs(moved) > SAME_PLACE) {
        store.set(
          `containerShift${id}`,
          (store.peek(`containerShift${id}`) ?? 0) - moved,
        );
      }

      const growth = this.grown.get(key);

      if (growth !== undefined) {
        store.set(
          `containerReveal${id}`,
          (store.peek(`containerReveal${id}`) ?? 0) + growth,
        );
      }
    }

    this.grown.clear();
    if (this.timer !== undefined) clearTimeout(this.timer);
    this.timer = setTimeout(() => {
      this.timer = undefined;
      this.settle();
    }, this.options.getDuration());
  }

  /** Забыть незаконченное: дальше раскладкой распоряжается кто-то другой. */
  cancel(): void {
    this.before = undefined;
    this.grown.clear();
    if (this.timer === undefined && this.kept.length === 0) return;
    this.settle();
  }

  dispose(): void {
    if (this.timer !== undefined) clearTimeout(this.timer);
    this.timer = undefined;
  }

  private settle(): void {
    if (this.timer !== undefined) clearTimeout(this.timer);
    this.timer = undefined;
    this.kept = [];
    this.revealing.clear();
    this.options.onSettled();
  }

  /**
   * На сколько уехала строка.
   *
   * Новая в кадре своего прежнего места не помнит и едет вместе с соседкой:
   * сжавшаяся строка подтягивает снизу и те, что раньше не были смонтированы.
   */
  private getMove(
    moves: { index: number; moved: number }[],
    index: number,
  ): number {
    let nearest = moves[0]?.moved ?? 0;

    for (const move of moves) {
      if (move.index > index) break;
      nearest = move.moved;
    }

    return nearest;
  }

  private getPlaces(): Map<string, IPlace> {
    const { store, metrics, pool } = this.options;
    // Слой прижат к концу вместе с раскладкой, а распорка двигает скролл.
    const origin =
      (store.peek("alignSize") ?? 0) - (store.peek("scrollAdjust") ?? 0);
    const places = new Map<string, IPlace>();

    for (let id = 0; id < pool.getCount(); id++) {
      const key = pool.getBinding(id)?.key;
      const index = key === undefined ? undefined : metrics.getIndexByKey(key);
      const position = store.peek(`containerPosition${id}`);

      if (
        key === undefined ||
        index === undefined ||
        position === undefined ||
        position === MEASURE_OFFSCREEN ||
        position === POSITION_OUT_OF_VIEW
      ) {
        continue;
      }

      places.set(key, { index, place: position + origin });
    }

    return places;
  }
}
