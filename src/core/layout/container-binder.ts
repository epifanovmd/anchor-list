import {
  layoutDebug,
  logLayoutBind,
  logLayoutRecycle,
  logStickyBind,
} from "../../debug";
import type {
  IAllocationResult,
  IContainerRequest,
  ListMetrics,
  ListStore,
} from "../../model";
import { ContainerPool, POSITION_OUT_OF_VIEW } from "../../model";
import type { IListPerfRecorder } from "../../perf";
import { listPerf } from "../../perf";
import {
  MEASURE_OFFSCREEN,
  resolveContainerPlacement,
} from "./container-placement";

/** Зависимости привязки контейнеров. */
export interface IContainerBinderOptions {
  /** Куда писать замер; по умолчанию — общий счёт. */
  perf?: IListPerfRecorder;
  store: ListStore;
  metrics: ListMetrics;
  pool: ContainerPool;
  getItem: (index: number) => unknown;
  itemsAreEqual?: (prev: unknown, next: unknown, index: number) => boolean;
  /** Предел смещения прилипшего элемента. */
  getStickyLimit: (index: number) => number | undefined;
  /**
   * Физических пикселей в точке: позиции контейнеров встают на сетку экрана.
   * Без него — 1, точка считается пикселем.
   */
  pixelRatio?: number;
  /**
   * Сдвиг слоя, принятый раскладкой вместо скролла; без него — ноль.
   *
   * Позиции в метриках его не знают — вычитается он на выходе в дерево.
   */
  getHeldShift?: () => number;
  /**
   * Строка открывается до нового размера.
   *
   * Подрезается и в кадре: прирост ещё не показан, и без границ он лёг бы поверх
   * соседних строк.
   */
  isRevealing?: (key: string) => boolean;
}

/** Запрошенные строки и границы подрезки на текущем проходе. */
export interface IBindParams {
  requests: IContainerRequest[];
  /** Версия данных и геометрии; при совпадении можно обновить только clipping. */
  revision?: number;
  /** Границы, за которыми содержимое строки подрезается по её слоту. */
  clipTop: number;
  clipEnd: number;
}

/**
 * Привязка контейнеров к элементам и раскладка их позиций.
 *
 * Зачем нужна: контейнер — единица монтирования. Он переживает смену элемента,
 * меняя пропы вместо перемонтирования поддерева, и всё, что список сообщает
 * дереву о содержимом ячейки, уходит адресными сигналами именно его номера.
 *
 * Какие проблемы решает:
 * - **строка, ушедшая из диапазона, остаётся на своём месте**, пока контейнер
 *   не понадобился другой, — см. {@link ContainerPool};
 * - **освобождённый контейнер уводится за пределы контента**, но только если он
 *   действительно остался без привязки: тот же контейнер мог тут же уйти под
 *   другой элемент, и уводить его тогда нельзя;
 * - **сигналы пишутся для всех запрошенных элементов**, а не только для
 *   сменивших привязку. Элемент может остаться на своём месте с новым объектом
 *   данных — так приходит правка сообщения, — и ячейка обязана его увидеть.
 *   Стор сравнивает значения по ссылке, поэтому лишних перерисовок это не даёт.
 */
export class ContainerBinder {
  private readonly options: IContainerBinderOptions;
  private readonly perf: IListPerfRecorder;
  private previousRequests: IContainerRequest[] = [];
  private previousRevision = -1;
  /** Сколько контейнеров было на прошлой напечатанной раздаче — для диагностики. */
  private previousCount = -1;

  constructor(options: IContainerBinderOptions) {
    this.options = options;
    this.perf = options.perf ?? listPerf;
  }

  /**
   * Разложить запрошенные элементы по контейнерам и опубликовать сигналы.
   *
   * @returns что сделал пул — по этим числам видно, хватает ли ему контейнеров.
   */
  bind({
    requests,
    revision,
    clipTop,
    clipEnd,
  }: IBindParams): IAllocationResult {
    const { store, pool, metrics } = this.options;

    if (
      revision !== undefined &&
      revision === this.previousRevision &&
      this.haveSameRequests(requests, this.previousRequests)
    ) {
      this.perf.count("bindSkipped");
      this.updateClipping(requests, clipTop, clipEnd);

      const cached = {
        changed: [],
        released: [],
        retained: [],
        count: pool.getCount(),
      };

      if (layoutDebug.enabled) this.reportBind(requests, cached, 0, true);

      return cached;
    }

    const containersBefore = pool.getCount();
    const allocation = pool.allocate(requests, key =>
      metrics.getIndexByKey(key),
    );
    const { released, count } = allocation;

    if (this.perf.enabled) {
      this.perf.count("rebind", allocation.changed.length);
      this.perf.count("release", released.length);
      this.perf.count("containerNew", count - containersBefore);
    }

    for (const id of released) {
      if (pool.getBinding(id) !== undefined) continue;

      store.set(`containerPosition${id}`, POSITION_OUT_OF_VIEW);
      store.set(`containerSticky${id}`, null);
    }

    for (const request of requests) {
      const id = pool.getContainerByKey(request.key);

      if (id === undefined) continue;

      this.publish(id, request, clipTop, clipEnd);
    }

    for (const key of allocation.retained) {
      this.publishRetained(key, clipTop, clipEnd);
    }

    store.set("numContainers", count);
    this.previousRequests = requests.map(request => ({ ...request }));
    this.previousRevision = revision ?? -1;

    if (layoutDebug.enabled) {
      this.reportBind(requests, allocation, released.length, false);
    }

    return allocation;
  }

  /** Все контейнеры остаются без элементов — список опустел. */
  releaseAll(): void {
    const { store, pool } = this.options;
    const { released, count } = pool.allocate([]);

    for (const id of released) {
      store.set(`containerPosition${id}`, POSITION_OUT_OF_VIEW);
    }

    store.set("numContainers", count);
    this.previousRequests = [];
    this.previousRevision = -1;
  }

  /**
   * Что сделала раздача — для диагностики.
   *
   * Перепривязки печатаются отдельной строкой на контейнер: по ним видно, попал
   * ли новый элемент в контейнер того же типа. Промах по типу означает
   * перемонтирование поддерева — самый дорогой случай смены элемента.
   */
  private reportBind(
    requests: IContainerRequest[],
    allocation: IAllocationResult,
    released: number,
    cached: boolean,
  ): void {
    // Раздача, ничего не изменившая, — половина всех проходов: диапазон
    // сдвинулся внутри уже привязанного набора, либо это второй проход того же
    // кадра после замеров. Строка о ней ничего не добавляет к соседней
    // `range`, а в логе таких строк больше, чем всех остальных вместе. Сколько
    // их было, считает замер.
    if (
      allocation.changed.length === 0 &&
      released === 0 &&
      allocation.count === this.previousCount
    ) {
      return;
    }

    this.previousCount = allocation.count;

    logLayoutBind({
      requests: requests.length,
      containers: allocation.count,
      rebound: allocation.changed.length,
      released,
      pinned: requests.filter(request => request.stickyEdge !== null).length,
      cached,
    });

    for (const binding of allocation.changed) {
      // Привязка, не сменившая элемент, переработкой не является: у неё
      // поменялись индекс или роль, а поддерево осталось на месте. Новый
      // контейнер — тем более: переиспользовать было нечего, и первая раздача
      // иначе печатала бы строку на каждый контейнер списка.
      if (
        binding.previousKey === undefined ||
        binding.previousKey === binding.key
      ) {
        continue;
      }

      logLayoutRecycle({
        container: binding.id,
        from: binding.previousKey,
        to: binding.key,
        type: binding.type,
        sameType:
          binding.previousType === undefined
            ? undefined
            : binding.previousType === binding.type,
      });
    }
  }

  /** Сигналы одного контейнера. */
  private publish(
    id: number,
    request: IContainerRequest,
    clipTop: number,
    clipEnd: number,
  ): void {
    const { store, metrics, getItem, getStickyLimit } = this.options;
    const placement = resolveContainerPlacement({
      pending: metrics.isPending(request.key),
      stickyEdge: request.stickyEdge,
      position: metrics.getPosition(request.index),
      size: metrics.getSize(request.index),
      viewportTop: clipTop,
      viewportEnd: clipEnd,
      pixelRatio: this.options.pixelRatio ?? 1,
    });

    const previousPosition = store.peek(`containerPosition${id}`);
    const position = this.toLayer(placement.position);

    store.set(
      `containerClipped${id}`,
      placement.clipped || this.isRevealing(request.key),
    );
    store.set(`containerItemKey${id}`, request.key);
    store.set(`containerItemIndex${id}`, request.index);
    const nextItem = getItem(request.index);
    const previousItem = store.peek(`containerItemData${id}`);

    if (
      previousItem !== nextItem &&
      !(
        previousItem !== undefined &&
        nextItem !== undefined &&
        this.options.itemsAreEqual?.(previousItem, nextItem, request.index)
      )
    ) {
      store.set(`containerItemData${id}`, nextItem);
    }
    store.set(`containerPosition${id}`, position);
    store.set(`containerItemType${id}`, request.type);
    store.set(`containerItemSize${id}`, placement.size);
    store.set(`containerSticky${id}`, request.stickyEdge);

    const stickyLimit = request.stickyEdge
      ? getStickyLimit(request.index)
      : undefined;

    store.set(`containerStickyLimit${id}`, stickyLimit);

    if (request.stickyEdge) {
      logStickyBind({
        index: request.index,
        container: id,
        edge: request.stickyEdge,
        position,
        size: placement.size,
        limit: stickyLimit,
        clipped: placement.clipped,
      });
    }
    if (previousPosition !== position) {
      store.notifyPosition(request.key, position);
    }
  }

  /**
   * Место строки, оставшейся в контейнере после ухода из диапазона.
   *
   * Только место: раскладка над ней едет, и на прежнем она легла бы поверх
   * видимых. Индекс и данные не трогаются — перерисовывать содержимое ради
   * строки за кадром незачем, их донесёт обычная публикация, когда строка
   * вернётся в диапазон.
   */
  private publishRetained(key: string, clipTop: number, clipEnd: number): void {
    const { store, metrics, pool } = this.options;
    const id = pool.getContainerByKey(key);
    const index = metrics.getIndexByKey(key);

    if (id === undefined || index === undefined) return;

    const placement = resolveContainerPlacement({
      pending: metrics.isPending(key),
      stickyEdge: null,
      position: metrics.getPosition(index),
      size: metrics.getSize(index),
      viewportTop: clipTop,
      viewportEnd: clipEnd,
      pixelRatio: this.options.pixelRatio ?? 1,
    });

    const retainedPosition = this.toLayer(placement.position);

    if (store.peek(`containerPosition${id}`) !== retainedPosition) {
      store.set(`containerPosition${id}`, retainedPosition);
      store.notifyPosition(key, retainedPosition);
    }
    store.set(`containerItemSize${id}`, placement.size);
    store.set(
      `containerClipped${id}`,
      placement.clipped || this.isRevealing(key),
    );
  }

  private isRevealing(key: string): boolean {
    return this.options.isRevealing?.(key) ?? false;
  }

  /** Позиция контейнера в дереве; ждущий замера стоит вне контента как есть. */
  private toLayer(position: number): number {
    return position === MEASURE_OFFSCREEN
      ? position
      : position - (this.options.getHeldShift?.() ?? 0);
  }

  private updateClipping(
    requests: IContainerRequest[],
    clipTop: number,
    clipEnd: number,
  ): void {
    const { store, pool, metrics } = this.options;

    for (const request of requests) {
      const id = pool.getContainerByKey(request.key);

      if (id === undefined) continue;

      const placement = resolveContainerPlacement({
        pending: metrics.isPending(request.key),
        stickyEdge: request.stickyEdge,
        position: metrics.getPosition(request.index),
        size: metrics.getSize(request.index),
        viewportTop: clipTop,
        viewportEnd: clipEnd,
        pixelRatio: this.options.pixelRatio ?? 1,
      });

      store.set(
        `containerClipped${id}`,
        placement.clipped || this.isRevealing(request.key),
      );
    }
  }

  private haveSameRequests(
    current: IContainerRequest[],
    previous: IContainerRequest[],
  ): boolean {
    if (current.length !== previous.length) return false;

    return current.every((request, index) => {
      const before = previous[index];

      return (
        before?.key === request.key &&
        before.index === request.index &&
        before.type === request.type &&
        before.stickyEdge === request.stickyEdge
      );
    });
  }
}
