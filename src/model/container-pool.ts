import type { AnchorListStickyEdge } from "../types";

/** Запрос на отрисовку элемента в контейнере. */
export interface IContainerRequest {
  index: number;
  key: string;
  type: string;
  /** Кромка, к которой элемент прилипает; null — обычный элемент. */
  stickyEdge: AnchorListStickyEdge | null;
}

/** Привязка контейнера к элементу. */
export interface IContainerBinding {
  id: number;
  key: string;
  index: number;
  type: string;
  stickyEdge: AnchorListStickyEdge | null;
  /**
   * Что было в этом контейнере до привязки; undefined — контейнер новый.
   *
   * Нужно диагностике: по паре «было — стало» видно, попал ли элемент в
   * контейнер того же типа. Промах по типу означает перемонтирование
   * поддерева — самую дорогую смену элемента, и по логу её ни с чем не спутать.
   */
  previousKey?: string;
  previousType?: string;
}

/** Изменение привязок после `allocate`. */
export interface IAllocationResult {
  /** Контейнеры, сменившие элемент: их поддерево нужно перерисовать. */
  changed: IContainerBinding[];
  /** Контейнеры, оставшиеся без элемента. */
  released: number[];
  /** Ключи строк, ушедших из запроса, но оставшихся на своих местах. */
  retained: string[];
  /** Сколько контейнеров существует после аллокации. */
  count: number;
}

/** Индекс строки в текущих данных; undefined — её больше нет. */
export type LocateItem = (key: string) => number | undefined;

/**
 * Дальше стольких строк от диапазона строка на месте не остаётся.
 *
 * Держать её дороже, чем она того стоит: позиция — сумма размеров всех строк
 * выше, и ради одной далёкой раскладка досчитывалась бы до неё на каждом
 * замере.
 */
const RETAIN_DISTANCE = 100;

/**
 * Пул контейнеров.
 *
 * Контейнер — единица монтирования: он переживает смену элемента, меняя пропы
 * вместо перемонтирования поддерева. Свободный контейнер того же типа
 * предпочтительнее любого другого — попадание по типу означает совпадающую
 * структуру поддерева.
 *
 * Строка, ушедшая из диапазона, контейнер не освобождает, а остаётся в нём,
 * пока он не понадобится другой. Диапазон дышит вместе со скоростью: запас по
 * ходу движения растёт на броске и сходит на нет к остановке, — и строки,
 * отрисованные впереди, выгонялись бы на торможении, чтобы на следующем броске
 * рисоваться заново. То же на развороте. Лишнего при этом не монтируется:
 * контейнер так и так существует, вопрос лишь в том, пустой он или с готовой
 * строкой.
 *
 * Прилипающие контейнеры живут отдельно: их держат смонтированными и за
 * пределами видимого диапазона, поэтому под обычные элементы они не уходят.
 */
export class ContainerPool {
  private bindings = new Map<number, IContainerBinding>();
  private containerByKey = new Map<string, number>();
  private free: number[] = [];
  /** Тип последнего элемента контейнера — по нему ищется совпадение при переиспользовании. */
  private lastTypeById = new Map<number, string>();
  /** Ключ последнего элемента контейнера — печатается диагностикой переработки. */
  private lastKeyById = new Map<number, string>();
  /** Sticky и обычные контейнеры имеют разную React/Reanimated-структуру. */
  private lastStickyEdgeById = new Map<number, AnchorListStickyEdge | null>();
  private nextId = 0;
  /**
   * Строки вне запроса, ещё стоящие в контейнерах: ближние в начале.
   *
   * Живёт в пределах одной раздачи: расстояния меряются до её диапазона.
   */
  private idle: { key: string; id: number; type: string }[] = [];

  /** К какому элементу привязан контейнер; undefined — свободен. */
  getBinding(id: number): IContainerBinding | undefined {
    return this.bindings.get(id);
  }

  /** Контейнер под элементом; undefined — элемент не отрисован. */
  getContainerByKey(key: string): number | undefined {
    return this.containerByKey.get(key);
  }

  /** Сколько контейнеров создано за всё время: столько их и смонтировано. */
  getCount(): number {
    return this.nextId;
  }

  /**
   * Привязать контейнеры к запрошенному набору элементов.
   *
   * @param locate где строка в текущих данных. Без него строки вне запроса
   * отпускаются сразу: судить, стоит ли их держать, не по чему.
   */
  allocate(
    requests: IContainerRequest[],
    locate?: LocateItem,
  ): IAllocationResult {
    const requestedKeys = new Set(requests.map(request => request.key));
    const released = this.releaseUnrequested(requestedKeys, requests, locate);
    const changed: IContainerBinding[] = [];

    for (const request of requests) {
      const existingId = this.containerByKey.get(request.key);

      if (existingId !== undefined) {
        const binding = this.bindings.get(existingId)!;

        if (
          binding.index === request.index &&
          binding.stickyEdge === request.stickyEdge
        ) {
          continue;
        }

        binding.index = request.index;
        binding.stickyEdge = request.stickyEdge;
        this.lastStickyEdgeById.set(existingId, request.stickyEdge);
        // Элемент тот же, сменились индекс или роль: содержимое контейнера не
        // перерабатывается, и «было» здесь равно «стало» — иначе диагностика
        // считала бы такую привязку переработкой и указывала на давно ушедший
        // элемент.
        changed.push({
          ...binding,
          previousKey: binding.key,
          previousType: binding.type,
        });
        continue;
      }

      changed.push(this.bind(request));
    }

    const retained = this.idle.map(({ key }) => key);

    this.idle = [];

    return { changed, released, retained, count: this.nextId };
  }

  private releaseUnrequested(
    requestedKeys: Set<string>,
    requests: IContainerRequest[],
    locate: LocateItem | undefined,
  ): number[] {
    const released: number[] = [];
    const idle: { key: string; id: number; type: string; distance: number }[] =
      [];
    let first = Infinity;
    let last = -Infinity;

    // Прилипший якорь держится и далеко за диапазоном — границ он не задаёт.
    for (const { index, stickyEdge } of requests) {
      if (stickyEdge !== null) continue;
      if (index < first) first = index;
      if (index > last) last = index;
    }

    for (const [key, id] of this.containerByKey) {
      if (requestedKeys.has(key)) continue;

      const { type, stickyEdge } = this.bindings.get(id)!;
      const index = stickyEdge === null ? locate?.(key) : undefined;
      const distance =
        index === undefined ? Infinity : Math.max(first - index, index - last);

      if (distance <= RETAIN_DISTANCE) {
        idle.push({ key, id, type, distance });
        continue;
      }

      this.unbind(key, id);
      this.free.push(id);
      released.push(id);
    }

    this.idle = idle.sort((a, b) => a.distance - b.distance);

    return released;
  }

  private unbind(key: string, id: number): void {
    this.containerByKey.delete(key);
    this.bindings.delete(id);
  }

  /** Забрать контейнер у самой дальней строки вне запроса. */
  private takeIdle(type?: string): number | undefined {
    for (let i = this.idle.length - 1; i >= 0; i--) {
      const row = this.idle[i]!;

      if (type !== undefined && row.type !== type) continue;

      this.idle.splice(i, 1);
      this.unbind(row.key, row.id);

      return row.id;
    }

    return undefined;
  }

  private bind(request: IContainerRequest): IContainerBinding {
    const { id, previousType } = this.take(request.type, request.stickyEdge);
    const binding: IContainerBinding = {
      id,
      key: request.key,
      index: request.index,
      type: request.type,
      stickyEdge: request.stickyEdge,
      previousKey: this.lastKeyById.get(id),
      previousType,
    };

    this.bindings.set(id, binding);
    this.containerByKey.set(request.key, id);
    this.lastKeyById.set(id, request.key);

    return { ...binding };
  }

  /**
   * Контейнер того же типа — свободный или из-под строки вне запроса, иначе
   * любой из них, иначе новый.
   *
   * Возвращает вместе с номером тип, который в контейнере был: узнать его после
   * выбора уже нельзя — выбор его и перезаписывает, — а диагностике переработки
   * нужна именно пара «было — стало».
   */
  private take(
    type: string,
    stickyEdge: AnchorListStickyEdge | null,
  ): { id: number; previousType: string | undefined } {
    for (let i = this.free.length - 1; i >= 0; i--) {
      const id = this.free[i]!;

      if (
        this.lastTypeById.get(id) === type &&
        this.lastStickyEdgeById.get(id) === stickyEdge
      ) {
        this.free.splice(i, 1);

        return { id, previousType: type };
      }
    }

    // Строки вне запроса бывают только обычными: прилипающая отпускается сразу.
    const canTakeIdle = stickyEdge === null;
    const sameType = canTakeIdle ? this.takeIdle(type) : undefined;

    if (sameType !== undefined) return { id: sameType, previousType: type };

    // Тип можно сменить внутри той же структуры, а sticky-роль — нет: переход
    // между View и Animated.View перемонтировал бы перерабатываемое содержимое.
    let compatibleIndex = -1;

    for (let i = this.free.length - 1; i >= 0; i--) {
      if (this.lastStickyEdgeById.get(this.free[i]!) === stickyEdge) {
        compatibleIndex = i;
        break;
      }
    }
    const anyFree =
      compatibleIndex === -1
        ? canTakeIdle
          ? this.takeIdle()
          : undefined
        : this.free.splice(compatibleIndex, 1)[0];

    if (anyFree !== undefined) {
      const previousType = this.lastTypeById.get(anyFree);

      this.lastTypeById.set(anyFree, type);

      return { id: anyFree, previousType };
    }

    const id = this.nextId++;

    this.lastTypeById.set(id, type);
    this.lastStickyEdgeById.set(id, stickyEdge);

    return { id, previousType: undefined };
  }

  /** Полный сброс — при структурной смене данных, когда ключи не пересекаются. */
  reset(): void {
    this.bindings.clear();
    this.containerByKey.clear();
    this.idle = [];
    this.free = [];
    for (let id = 0; id < this.nextId; id++) {
      this.free.push(id);
    }
  }
}
