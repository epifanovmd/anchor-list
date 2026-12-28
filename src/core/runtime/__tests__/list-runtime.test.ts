import {
  createAnchorListSizeCache,
  ListStore,
  POSITION_OUT_OF_VIEW,
} from "../../../model";
import type { IListCoverage } from "../../../perf";
import { listPerf } from "../../../perf";
import type { IScrollAdapter } from "../../scroll";
import { getStickyOffset } from "../../sticky";
import { ListRuntime } from "../list-runtime";
import type { IAnchorListRuntimeProps } from "../runtime-props";

const ITEM_SIZE = 100;
const SCROLL_LENGTH = 500;

globalThis.cancelAnimationFrame = (id: number | null | undefined) =>
  clearTimeout(id ?? undefined);

interface IRow {
  id: string;
  size: number;
}

const rows = (count: number, prefix = "k", size = ITEM_SIZE): IRow[] =>
  Array.from({ length: count }, (_, index) => ({
    id: `${prefix}${index}`,
    size,
  }));

const createProps = (
  data: IRow[],
  overrides: Partial<IAnchorListRuntimeProps<IRow>> = {},
): IAnchorListRuntimeProps<IRow> => ({
  data,
  keyExtractor: item => item.id,
  getFixedItemSize: item => item.size,
  estimatedItemSize: ITEM_SIZE,
  gap: 0,
  drawDistance: 0,
  startReachedThreshold: 0.5,
  endReachedThreshold: 0.5,
  maintainScrollAtEndThreshold: 0.1,
  maintainScrollAtEnd: false,
  maintainScrollAtEndAnimated: false,
  maintainScrollAtEndGrowth: "hold",
  maintainVisibleContentPositionData: false,
  maintainVisibleContentPositionSize: false,
  ...overrides,
});

const createRuntime = (
  data = rows(40),
  overrides: Partial<IAnchorListRuntimeProps<IRow>> = {},
) => {
  const store = new ListStore();
  const adapter: IScrollAdapter = {
    scrollToEnd: jest.fn(),
    scrollToOffset: jest.fn(),
    getOffset: jest.fn(() => 0),
  };
  const runtime = new ListRuntime<IRow>(store, createProps(data, overrides));

  runtime.setAdapter(adapter);
  runtime.setScrollLength(SCROLL_LENGTH);

  return { store, runtime, adapter };
};

const nextFrame = () => jest.advanceTimersByTime(16);

/** Мгновенный переход выполнен: его строки смонтированы, скролл ушёл. */
const land = () => {
  for (let frame = 0; frame < 7; frame++) nextFrame();
};

/**
 * Лента встала.
 *
 * Пока она едет, компенсацию принимает раскладка, и нативный сдвиг копится до
 * остановки. Проверкам самого сдвига движение ни к чему.
 */
const rest = () => jest.advanceTimersByTime(400);

/** Подрезано ли содержимое контейнера под ключом; undefined — ключ не разложен. */
const clippedByKey = (store: ListStore, key: string): boolean | undefined => {
  const count = store.peek("numContainers") ?? 0;

  for (let id = 0; id < count; id++) {
    if (store.peek(`containerItemKey${id}`) === key) {
      return store.peek(`containerClipped${id}`);
    }
  }

  return undefined;
};

/** Ключи, разложенные по контейнерам в текущий момент. */
const boundKeys = (store: ListStore): string[] => {
  const count = store.peek("numContainers") ?? 0;
  const keys: string[] = [];

  for (let id = 0; id < count; id++) {
    const key = store.peek(`containerItemKey${id}`);
    const position = store.peek(`containerPosition${id}`);

    if (key !== undefined && position !== POSITION_OUT_OF_VIEW) keys.push(key);
  }

  return keys.sort();
};

describe("ListRuntime — раскладка", () => {
  beforeEach(() => {
    jest.useFakeTimers();
    globalThis.requestAnimationFrame = (callback: FrameRequestCallback) =>
      setTimeout(() => callback(0), 16) as unknown as number;
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it("считает диапазон после измерения вьюпорта", () => {
    const { store, runtime } = createRuntime();

    expect(runtime.getScrollLength()).toBe(SCROLL_LENGTH);
    expect(runtime.getRange()).toMatchObject({ start: 0, end: 4 });
    expect(store.peek("totalSize")).toBe(4000);
    expect(store.peek("scrollLength")).toBe(SCROLL_LENGTH);
  });

  it("монтирует только элементы диапазона", () => {
    const { store } = createRuntime();

    expect(boundKeys(store)).toEqual(["k0", "k1", "k2", "k3", "k4", "k5"]);
  });

  it("сдвигает диапазон вместе со скроллом", () => {
    const { store, runtime } = createRuntime();

    runtime.setScroll(1000);

    expect(runtime.getScroll()).toBe(1000);
    expect(runtime.getRange()).toMatchObject({ start: 10, end: 14 });
    expect(boundKeys(store)).toContain("k12");
    expect(boundKeys(store)).not.toContain("k0");
  });

  it("расширяет диапазон буфером отрисовки", () => {
    const { runtime } = createRuntime(rows(40), { drawDistance: 250 });

    runtime.setScroll(1000);
    // Переход с 0 на 1000 — скачок дальше экрана, и сразу после него держится
    // только видимое; полный буфер — когда скролл встал.
    jest.advanceTimersByTime(200);

    expect(runtime.getRange()).toMatchObject({
      startBuffered: 7,
      endBuffered: 17,
    });
  });

  it("не пересчитывает раскладку на повторном смещении", () => {
    const { store, runtime } = createRuntime();

    runtime.setScroll(1000);

    const listener = jest.fn();

    store.listen("containerPosition0", listener);
    runtime.setScroll(1000);

    expect(listener).not.toHaveBeenCalled();
  });

  it("освобождает контейнеры на опустевшем списке", () => {
    const { store, runtime } = createRuntime();

    runtime.setProps(createProps([]));

    expect(store.peek("totalSize")).toBe(0);
    expect(boundKeys(store)).toEqual([]);
    expect(runtime.getRange().end).toBeLessThan(runtime.getRange().start);
  });

  it("не меняет размер вьюпорта на то же значение", () => {
    const { store, runtime } = createRuntime();
    const listener = jest.fn();

    store.listen("scrollLength", listener);
    runtime.setScrollLength(SCROLL_LENGTH);

    expect(listener).not.toHaveBeenCalled();
  });

  it("отдаёт позицию элемента и элемент по индексу", () => {
    const { runtime } = createRuntime();

    expect(runtime.getPositionAtIndex(3)).toBe(300);
    expect(runtime.getPositionAtIndex(-1)).toBeUndefined();
    expect(runtime.getPositionAtIndex(100)).toBeUndefined();
    expect(runtime.getItemAt(3)).toMatchObject({ id: "k3" });
  });
});

describe("ListRuntime — координаты шапки", () => {
  beforeEach(() => {
    jest.useFakeTimers();
    globalThis.requestAnimationFrame = (callback: FrameRequestCallback) =>
      setTimeout(() => callback(0), 16) as unknown as number;
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it("считает видимыми только строки, реально попавшие в кадр", () => {
    const { runtime } = createRuntime();

    runtime.setHeaderSize(200);

    // Шапка съела 200 из 500: под ней помещаются три строки, а не пять.
    expect(runtime.getRange()).toMatchObject({ start: 0, end: 2 });
  });

  it("отдаёт смещение скролла в координатах контента", () => {
    const { runtime } = createRuntime();

    runtime.setHeaderSize(60);
    runtime.setScroll(1060);

    // Наружу — то же число, что у нативного скролла; внутрь — координаты
    // элементов, в которых считается раскладка.
    expect(runtime.getScroll()).toBe(1060);
    expect(runtime.getRange()).toMatchObject({ start: 10, end: 14 });
  });

  it("пересчитывает раскладку, когда шапка измерилась", () => {
    const { runtime } = createRuntime();

    runtime.setScroll(1060);
    runtime.setHeaderSize(60);

    // Нативное смещение не менялось — сместилось начало элементов.
    expect(runtime.getScroll()).toBe(1060);
    expect(runtime.getRange()).toMatchObject({ start: 10, end: 14 });
  });

  it("считает расстояние до конца по полной высоте контента", () => {
    const { store, runtime } = createRuntime();

    runtime.setHeaderSize(60);
    runtime.setContentSize(4060);
    runtime.setScroll(3560);

    // Ровно конец контента: ни раньше на высоту шапки, ни позже.
    expect(store.peek("distanceFromEnd")).toBe(0);
    expect(store.peek("isAtEnd")).toBe(true);
  });

  it("удерживает позицию при вставке сверху под шапкой", () => {
    const { store, runtime } = createRuntime(rows(40), {
      maintainVisibleContentPositionData: true,
    });

    runtime.setHeaderSize(60);
    runtime.setContentSize(4060);
    runtime.setScroll(1060);
    rest();

    runtime.setProps(
      createProps([...rows(5, "h"), ...rows(40)], {
        maintainVisibleContentPositionData: true,
      }),
    );

    expect(store.peek("scrollAdjust")).toBe(500);
    expect(runtime.getScroll()).toBe(1560);
  });

  /**
   * Жалоба: с `contentContainerStyle.paddingTop` диапазон, кромки, прилипание
   * и переход к строке смещены ровно на величину отступа.
   *
   * Строки лежат под шапкой, а шапка — под отступом контента: начало
   * координат элементов — это конец шапки, а не её высота.
   */
  it("учитывает отступ контента перед шапкой", () => {
    const { store, runtime, adapter } = createRuntime();

    runtime.setHeaderSize(60, 24);

    expect(store.peek("contentOrigin")).toBe(84);
    expect(store.peek("headerSize")).toBe(60);
    expect(runtime.getPositionAtIndex(10)).toBe(1084);

    runtime.scrollToIndex({ index: 10 });
    // Дальний переход ждёт отрисовки строк цели.
    jest.advanceTimersByTime(16 * 8);
    expect(adapter.scrollToOffset).toHaveBeenLastCalledWith(1084, false);

    runtime.setScroll(1084);
    expect(runtime.getRange()).toMatchObject({ start: 10, end: 14 });
  });

  it("учитывает отступ контента и без шапки", () => {
    const { store, runtime } = createRuntime();

    runtime.setHeaderSize(0, 24);

    expect(store.peek("contentOrigin")).toBe(24);
    expect(runtime.getPositionAtIndex(0)).toBe(24);
  });

  it("отдаёт начало координат элементов наружу", () => {
    const { store, runtime } = createRuntime();

    runtime.setHeaderSize(60);

    // Прилипание живёт на UI-потоке и позиции строк получает в координатах
    // элементов, а смещение скролла — нативное. Перевести одно в другое оно
    // может только этой величиной.
    expect(store.peek("contentOrigin")).toBe(60);
  });

  /**
   * Та самая жалоба: с шапкой прилипшая дата вставала не у кромки, а ниже неё
   * ровно на высоту шапки.
   *
   * Считается здесь то же, что видит глаз: экранная координата якоря. Она
   * складывается из начала контента, позиции строки и смещения прилипания —
   * за вычетом того, куда уехал нативный скролл.
   */
  it("ставит прилипший якорь у самой кромки, а не ниже неё на высоту шапки", () => {
    const { store, runtime } = createRuntime(rows(40), {
      sticky: [{ edge: "start", indices: [0, 10] }],
    });

    runtime.setHeaderSize(60);
    runtime.setScroll(660);

    const origin = store.peek("contentOrigin") ?? 0;
    const geometry = runtime.getStickyGeometry(0)!;
    const offset = getStickyOffset({
      edge: "start",
      position: geometry.position,
      size: geometry.size,
      scrollLength: SCROLL_LENGTH,
      scroll: 660,
      edgeOffset: 0,
      limit: geometry.limit,
      stickySize: geometry.size,
      contentOrigin: origin,
    });

    expect(origin + geometry.position + offset - 660).toBe(0);
  });
});

describe("ListRuntime — измерения", () => {
  beforeEach(() => {
    jest.useFakeTimers();
    globalThis.requestAnimationFrame = (callback: FrameRequestCallback) =>
      setTimeout(() => callback(0), 16) as unknown as number;
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it("копит измерения до конца кадра", () => {
    const { store, runtime } = createRuntime(rows(40), {
      getFixedItemSize: undefined,
    });

    for (let index = 0; index < 5; index++) {
      runtime.setItemSize(`k${index}`, 60);
    }

    // Пересчёт на каждое измерение стоил бы стольких же полных проходов.
    expect(store.peek("totalSize")).toBe(4000);

    nextFrame();

    // Пять измеренных по 60, остальные — по накопленному среднему того же типа:
    // до первых замеров им доставалась догадка из пропа, и держаться за неё
    // незачем.
    expect(store.peek("totalSize")).toBe(2400);
  });

  it("не принимает измерение, ничего не меняющее в раскладке", () => {
    const { runtime } = createRuntime(rows(40), {
      getFixedItemSize: undefined,
    });

    runtime.setItemSize("k0", 60);
    nextFrame();

    const scheduled = jest.getTimerCount();

    // Доли пикселя — шум округления экрана.
    runtime.setItemSize("k0", 60.3);

    expect(jest.getTimerCount()).toBe(scheduled);
  });

  it("не перебивает объявленный размер измерением", () => {
    const { store, runtime } = createRuntime();

    runtime.setItemSize("k0", 333);
    nextFrame();

    expect(store.peek("totalSize")).toBe(4000);
  });

  /**
   * Жалоба: на очень быстром скролле экран пустой почти целиком даже после
   * прохода раскладки.
   *
   * Замеры применяются кадром позже, а на загруженном JS — через десятки
   * миллисекунд. Скролл за это время уезжает на несколько экранов, и проход,
   * посчитанный по смещению последнего события, перепривязывал контейнеры туда,
   * где пользователя уже нет: двойная работа и пустой кадр.
   */
  it("применяет замеры по живому смещению, когда скролл ушёл вперёд", () => {
    const { runtime, adapter } = createRuntime(rows(400), {
      getFixedItemSize: undefined,
    });
    let live = 900;

    (adapter.getOffset as jest.Mock).mockImplementation(() => live);
    runtime.setScroll(900);
    nextFrame();
    live = 1000;
    runtime.setScroll(1000);

    // Событие о новом месте ещё не дошло, а замер уже ждёт конца кадра.
    live = 6000;
    runtime.setItemSize("k12", 120);
    nextFrame();

    expect(runtime.getScroll()).toBe(6000);
    expect(runtime.getRange().start).toBeGreaterThan(40);
  });

  /** Живое смещение позади — устарело как раз оно: назад раскладка не едет. */
  it("не откатывает замером раскладку к отставшему живому смещению", () => {
    const { runtime, adapter } = createRuntime(rows(400), {
      getFixedItemSize: undefined,
    });
    let live = 900;

    (adapter.getOffset as jest.Mock).mockImplementation(() => live);
    runtime.setScroll(900);
    nextFrame();
    live = 1000;
    runtime.setScroll(1000);

    live = 400;
    runtime.setItemSize("k12", 120);
    nextFrame();

    expect(runtime.getScroll()).toBe(1000);
  });

  /**
   * Жалоба: на очень быстром скролле (Release, 100k px/s) виден только кусочек
   * сверху, остальное — пустота.
   *
   * Применение замеров идёт в начале кадра по смещению, которое скролл уже
   * покинул, и отмечалось как проход этого кадра. Событие скролла, пришедшее
   * следом, считалось лишним и откладывалось на следующий кадр — где снова
   * сливалось с замерами. Раскладка отставала от скролла на кадр: на такой
   * скорости это три экрана.
   */
  it("не откладывает событие скролла из-за применения замеров", () => {
    const { runtime, adapter } = createRuntime(rows(400), {
      getFixedItemSize: undefined,
    });
    let live = 500;

    (adapter.getOffset as jest.Mock).mockImplementation(() => live);
    runtime.setScroll(500);
    nextFrame();
    runtime.setItemSize("k5", 120);
    nextFrame();

    live = 2000;
    runtime.setScroll(2000);

    // Строки считаются по среднему замеренных — 120: смещение 2000 — это k16.
    // Отложенный проход оставил бы диапазон у k4.
    expect(runtime.getRange().start).toBe(16);
  });

  it("сливает в один проход события одного кадра", () => {
    const { runtime, adapter } = createRuntime(rows(400));
    let live = 500;

    (adapter.getOffset as jest.Mock).mockImplementation(() => live);
    runtime.setScroll(500);
    live = 600;
    runtime.setScroll(600);

    // Второе событие кадра ждёт кадра и идёт по живому смещению.
    expect(runtime.getRange().start).toBe(5);

    nextFrame();

    expect(runtime.getRange().start).toBe(6);
  });

  /**
   * Жалоба та же: на 100k px/s виден только кусочек сверху.
   *
   * Отложенный проход идёт в начале кадра и отмечался как проход этого кадра.
   * Событие скролла, пришедшее следом в том же кадре, снова откладывалось — и
   * так на каждом кадре: однажды начав откладывать, список уже не выходил из
   * отставания на кадр.
   */
  it("не откладывает событие из-за отложенного прохода начала кадра", () => {
    const { runtime, adapter } = createRuntime(rows(400));
    let live = 500;

    (adapter.getOffset as jest.Mock).mockImplementation(() => live);
    runtime.setScroll(500);
    live = 600;
    runtime.setScroll(600);
    nextFrame();

    live = 2000;
    runtime.setScroll(2000);

    expect(runtime.getRange().start).toBe(20);
  });

  /**
   * Скачок дальше экрана: только то, что в кадре, — проход успевает к кадру.
   * Полный запас возвращается, когда скачки кончились.
   */
  it("на скачке дальше экрана рисует только видимое, запас — когда скролл встал", () => {
    const { runtime, adapter } = createRuntime(rows(400), {
      drawDistance: 300,
    });
    let live = 500;

    (adapter.getOffset as jest.Mock).mockImplementation(() => live);
    runtime.setScroll(500);
    nextFrame();
    live = 3000;
    runtime.setScroll(3000);

    expect(runtime.getRange()).toMatchObject({
      startBuffered: 29,
      endBuffered: 35,
    });

    // Событий больше нет — скролл встал.
    jest.advanceTimersByTime(200);

    const range = runtime.getRange();

    expect(range.startBuffered).toBeLessThanOrEqual(27);
    expect(range.endBuffered).toBeGreaterThanOrEqual(38);
  });

  /**
   * Жалоба: после правки для 100k на 40k появилась пустота.
   *
   * Скачок дальше экрана, но в пределах запаса вперёд, запас и покрывает — так
   * и было, пока порогом не стал один экран. Только видимое без запаса здесь
   * оставляет кадр после скачка пустым.
   */
  it("держит полный запас на скачке, который запас вперёд покрывает", () => {
    const { runtime, adapter } = createRuntime(rows(400), {
      drawDistance: 300,
    });
    let live = 500;

    (adapter.getOffset as jest.Mock).mockImplementation(() => live);
    runtime.setScroll(500);
    nextFrame();
    // 800 px — дальше экрана в 500, но ближе запаса вперёд: 300 + 1.5 экрана.
    live = 1300;
    runtime.setScroll(1300);

    expect(runtime.getRange().endBuffered).toBeGreaterThanOrEqual(21);
  });

  it("возвращает запас на первом событии короче экрана", () => {
    const { runtime, adapter } = createRuntime(rows(400), {
      drawDistance: 300,
    });
    let live = 500;

    (adapter.getOffset as jest.Mock).mockImplementation(() => live);
    runtime.setScroll(500);
    nextFrame();
    live = 3000;
    runtime.setScroll(3000);
    nextFrame();
    live = 3100;
    runtime.setScroll(3100);

    expect(runtime.getRange().startBuffered).toBeLessThanOrEqual(28);
    expect(runtime.getRange().endBuffered).toBeGreaterThanOrEqual(39);
  });

  it("отбрасывает замер после перепривязки контейнера", () => {
    const { runtime } = createRuntime(rows(40), {
      getFixedItemSize: undefined,
      recycleItems: true,
    });
    const id = runtime.pool.getContainerByKey("k0")!;

    expect(runtime.isItemSizeFixed("k0")).toBe(false);
    expect(runtime.shouldRecycleItems()).toBe(true);

    const timersBefore = jest.getTimerCount();

    runtime.setContainerItemSize(id, "старый-ключ", 60);
    expect(jest.getTimerCount()).toBe(timersBefore);

    runtime.setContainerItemSize(id, "k0", 60);
    expect(jest.getTimerCount()).toBe(timersBefore + 1);
  });
});

describe("ListRuntime — удержание позиции", () => {
  beforeEach(() => {
    jest.useFakeTimers();
    globalThis.requestAnimationFrame = (callback: FrameRequestCallback) =>
      setTimeout(() => callback(0), 16) as unknown as number;
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it("компенсирует вставку выше вьюпорта", () => {
    const { store, runtime } = createRuntime(rows(40), {
      maintainVisibleContentPositionData: true,
    });

    runtime.setScroll(1000);
    rest();
    runtime.setProps(
      createProps([...rows(5, "h"), ...rows(40)], {
        maintainVisibleContentPositionData: true,
      }),
    );

    expect(runtime.getScroll()).toBe(1500);
    expect(store.peek("scrollAdjust")).toBe(500);
    // Диапазон пересчитан по новому смещению, а не по старому.
    expect(runtime.getRange()).toMatchObject({ start: 15, end: 19 });
  });

  it("не считает программный переезд движением пользователя", () => {
    // Скролл к позиции — это прыжок на тысячи точек за одно событие. Посчитай
    // по нему скорость — выйдет сотня px/мс, какой палец не даёт; на этом
    // основании список выключил бы компенсацию размеров и раздул запас
    // отрисовки, а на экране это дрожание после каждого перехода.
    const { store, runtime } = createRuntime();

    runtime.setScroll(80, 1000);
    runtime.scrollToOffset(3000);
    runtime.setScroll(3000, 1016);

    expect(store.peek("velocity")).toBe(0);
  });

  it("считает скорость движения пальцем", () => {
    const { store, runtime } = createRuntime();

    runtime.onGestureBegin();
    runtime.setScroll(80, 1000);
    runtime.setScroll(240, 1016);

    expect(store.peek("velocity")).toBeGreaterThan(0);
  });

  it("компенсирует размер на программном скролле, не глядя на скорость", () => {
    // Пользователь смотрит на неподвижный экран: пропускать компенсацию не за
    // чем, даже если по числам «скорость» велика.
    const { store, runtime } = createRuntime(rows(40), {
      getFixedItemSize: undefined,
      maintainVisibleContentPositionSize: true,
    });

    for (let index = 0; index < 40; index++)
      runtime.setItemSize(`k${index}`, 100);

    nextFrame();
    runtime.scrollToOffset(1000);
    runtime.setScroll(1000, 1000);
    runtime.setItemSize("k0", 200);
    nextFrame();
    rest();

    expect(store.peek("scrollAdjust")).toBe(100);
  });

  it("не запускает MVCP по размеру во время начальной доводки", () => {
    const { store, runtime } = createRuntime(rows(40), {
      getFixedItemSize: undefined,
      initialScroll: { type: "end" },
      maintainVisibleContentPositionSize: true,
    });

    runtime.setContentSize(4000);
    runtime.setScroll(3500);

    // Часть целевого экрана уже измерена, поэтому для следующего замера есть
    // живой якорь. k35 оставляем оценочным: initialScroll всё ещё активен.
    for (let index = 36; index < 40; index++) {
      runtime.setItemSize(`k${index}`, 100);
    }
    nextFrame();

    runtime.setItemSize("k0", 200);
    nextFrame();

    // Начальная доводка сама задаёт абсолютный offset. Относительный нативный
    // сдвиг в той же транзакции конкурировал с ней и иногда применялся дважды.
    expect(store.peek("scrollAdjust")).toBe(0);
  });

  it("повторяет начальную позицию после подключения адаптера", () => {
    const store = new ListStore();
    const runtime = new ListRuntime<IRow>(
      store,
      createProps(rows(40), { initialScroll: { type: "end" } }),
    );
    const adapter: IScrollAdapter = {
      scrollToEnd: jest.fn(),
      scrollToOffset: jest.fn(),
      getOffset: jest.fn(() => 0),
    };

    runtime.setScrollLength(SCROLL_LENGTH);
    runtime.setContentSize(4000);
    expect(adapter.scrollToOffset).not.toHaveBeenCalled();

    runtime.setAdapter(adapter);

    expect(adapter.scrollToOffset).toHaveBeenCalledWith(3500, false);
  });

  it("принимает стартовую позицию, появившуюся до первого показа", () => {
    const { runtime, adapter } = createRuntime(rows(40), {
      getFixedItemSize: undefined,
    });

    runtime.setContentSize(4000);
    (adapter.scrollToOffset as jest.Mock).mockClear();

    runtime.setProps(
      createProps(rows(40), {
        getFixedItemSize: undefined,
        initialScroll: { type: "end" },
      }),
    );

    // Асинхронно загруженное сохранение успело до fallback первого показа —
    // список ещё скрыт и может открыть нужную позицию без видимого прыжка.
    expect(adapter.scrollToOffset).toHaveBeenCalledWith(3500, false);
  });

  it("завершает программную пометку событием с тем же offset", () => {
    const { store, runtime } = createRuntime(rows(400), {
      getFixedItemSize: undefined,
      maintainVisibleContentPositionSize: true,
    });

    for (let index = 0; index < 400; index++) {
      runtime.setItemSize(`k${index}`, 100);
    }
    nextFrame();

    // Разгоняемся выше порога компенсации.
    for (let frame = 1; frame <= 3; frame++) {
      jest.advanceTimersByTime(16);
      runtime.setScroll(10000 + frame * 400);
    }

    const offset = runtime.getScroll();

    expect(runtime.getVelocity()).toBeGreaterThan(15);

    runtime.scrollToOffset(offset);
    runtime.setScroll(offset);
    runtime.setItemSize("k0", 200);
    nextFrame();

    // Если равное событие не сняло программную пометку, высокая скорость была
    // проигнорирована и MVCP сделал ненужный сдвиг.
    expect(store.peek("scrollAdjust")).toBe(0);
  });

  it("не запускает прилипание к концу во время начальной доводки", () => {
    const { runtime, adapter } = createRuntime(rows(40), {
      getFixedItemSize: undefined,
      initialScroll: { type: "end" },
      maintainScrollAtEnd: true,
    });

    runtime.setContentSize(4000);
    runtime.setScroll(3500);
    (adapter.scrollToEnd as jest.Mock).mockClear();

    runtime.setItemSize("k39", 120);
    nextFrame();
    nextFrame();

    expect(adapter.scrollToEnd).not.toHaveBeenCalled();
  });

  it("не компенсирует, когда удержание выключено", () => {
    const { store, runtime } = createRuntime();

    runtime.setScroll(1000);
    runtime.setProps(createProps([...rows(5, "h"), ...rows(40)]));

    expect(runtime.getScroll()).toBe(1000);
    expect(store.peek("scrollAdjust")).toBe(0);
  });

  it("компенсирует изменение размера строки выше вьюпорта", () => {
    const { store, runtime } = createRuntime(rows(40), {
      getFixedItemSize: undefined,
      maintainVisibleContentPositionSize: true,
    });

    for (let index = 0; index < 40; index++)
      runtime.setItemSize(`k${index}`, 100);
    nextFrame();

    runtime.setScroll(1000);
    rest();
    runtime.setItemSize("k2", 300);
    nextFrame();

    expect(store.peek("scrollAdjust")).toBe(200);
    expect(runtime.getScroll()).toBe(1200);
  });

  it("публикует новые позиции и их компенсацию одним снимком", () => {
    const { store, runtime } = createRuntime(rows(40), {
      getFixedItemSize: undefined,
      maintainVisibleContentPositionSize: true,
    });

    for (let index = 0; index < 40; index++)
      runtime.setItemSize(`k${index}`, 100);
    nextFrame();
    runtime.setScroll(1000);
    rest();

    const seenAdjust: number[] = [];
    const capture = () =>
      seenAdjust.push(store.peek("scrollAdjust") ?? Number.NaN);

    store.listenPosition("k10", capture);
    store.listen("scrollAdjust", capture);

    runtime.setItemSize("k0", 200);
    nextFrame();

    // React не должен увидеть позицию k10=1100 при ещё старом adjust=0:
    // такой промежуточный commit и создаёт видимый кадр-прыжок.
    expect(seenAdjust.length).toBeGreaterThan(0);
    expect(seenAdjust.every(adjust => adjust === 100)).toBe(true);
  });

  /**
   * Жалоба: на быстром броске список встаёт колом, а замер показывает десятки
   * восстановлений позиции со средним сдвигом в четыре пикселя.
   *
   * В неизмеренной территории каждая новая строка приходит с настоящей высотой,
   * и каждый такой замер снимает якорь. Один flush тогда стоит двух полных
   * привязок вместо одной плюс нативной подстройки скролла — ради сдвига,
   * который никто не увидит: строку, ради которой он делается, уносит с экрана
   * раньше, чем сдвиг доедет.
   */
  it("не удерживает позицию по размеру, пока список летит", () => {
    const { store, runtime } = createRuntime(rows(400), {
      getFixedItemSize: undefined,
      maintainVisibleContentPositionSize: true,
    });

    for (let index = 0; index < 400; index++)
      runtime.setItemSize(`k${index}`, 100);
    nextFrame();

    // Вьюпорт 500px: три события подряд по 400px за кадр — 25px/мс, бросок.
    for (let frame = 1; frame <= 3; frame++) {
      jest.advanceTimersByTime(16);
      runtime.setScroll(10000 + frame * 400);
    }

    const scrollBefore = runtime.getScroll();

    runtime.setItemSize("k2", 300);
    nextFrame();

    expect(store.peek("scrollAdjust")).toBe(0);
    expect(runtime.getScroll()).toBe(scrollBefore);
  });

  /**
   * Обратная сторона: на спокойном скролле компенсация обязана работать как
   * работала. Пользователь читает и видит, как строка уезжает под ним.
   */
  it("удерживает позицию по размеру на спокойном скролле", () => {
    const { store, runtime } = createRuntime(rows(400), {
      getFixedItemSize: undefined,
      maintainVisibleContentPositionSize: true,
    });

    for (let index = 0; index < 400; index++)
      runtime.setItemSize(`k${index}`, 100);
    nextFrame();

    // 16px за кадр — один пиксель в миллисекунду, обычное чтение.
    for (let frame = 1; frame <= 3; frame++) {
      jest.advanceTimersByTime(16);
      runtime.setScroll(10000 + frame * 16);
    }

    runtime.setItemSize("k2", 300);
    nextFrame();
    rest();

    expect(store.peek("scrollAdjust")).toBe(200);
  });

  /**
   * Решение принимается в момент замера, а не в момент flush: к flush контент
   * уже вырос, и скорость к тому времени отвечает на другой вопрос. Якорь снят
   * на спокойном скролле — значит он обязан быть применён, даже если список
   * успел разогнаться.
   */
  it("доводит до конца компенсацию, снятую до броска", () => {
    const { store, runtime } = createRuntime(rows(400), {
      getFixedItemSize: undefined,
      maintainVisibleContentPositionSize: true,
    });

    for (let index = 0; index < 400; index++)
      runtime.setItemSize(`k${index}`, 100);
    nextFrame();

    runtime.setScroll(10000);
    runtime.setItemSize("k2", 300);

    // Бросок начался уже после того, как якорь был снят.
    for (let frame = 1; frame <= 3; frame++) {
      jest.advanceTimersByTime(16);
      runtime.setScroll(10000 + frame * 400);
    }
    nextFrame();
    rest();

    expect(store.peek("scrollAdjust")).toBe(200);
  });

  it("отбрасывает событие скролла, отправленное до применения сдвига", () => {
    const { runtime } = createRuntime(rows(40), {
      maintainVisibleContentPositionData: true,
    });

    runtime.setScroll(1000);
    rest();
    runtime.setProps(
      createProps([...rows(5, "h"), ...rows(40)], {
        maintainVisibleContentPositionData: true,
      }),
    );

    runtime.setScroll(1004);

    // Принять его — значит откатить только что сделанный сдвиг.
    expect(runtime.getScroll()).toBe(1500);
  });
});

describe("ListRuntime — кромки и скролл", () => {
  beforeEach(() => {
    jest.useFakeTimers();
    globalThis.requestAnimationFrame = (callback: FrameRequestCallback) =>
      setTimeout(() => callback(0), 16) as unknown as number;
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  /**
   * Жалоба: на резком броске шкала скорости прыгает заметно позже самого
   * броска.
   *
   * Смещение приходит из события скролла, а отметка времени бралась в момент,
   * когда до события дошли руки в JS. Это двое разных часов: на броске JS занят
   * сильнее всего, промежутки между обработками растягиваются, и скорость
   * выходит тем ниже настоящей, чем тяжелее идёт список. Здесь кадр ровно 16мс,
   * а обработка отстаёт втрое.
   */
  it("не занижает скорость, когда JS обрабатывает события с опозданием", () => {
    const { store, runtime } = createRuntime(rows(400));

    let eventTime = 0;

    for (let frame = 1; frame <= 8; frame++) {
      eventTime += 16;
      // Реальное время идёт втрое быстрее, чем кадры скролла.
      jest.advanceTimersByTime(48);
      runtime.setScroll(frame * 48, eventTime);
    }

    // 48px за 16мс — ровно три пикселя в миллисекунду.
    expect(store.peek("velocity")).toBeCloseTo(3, 5);
  });

  /**
   * Жалоба: после резкого броска число скорости так и висит.
   *
   * Скорость публикуется только на событии скролла, а когда список встал,
   * событий больше нет — последнее значение остаётся снаружи навсегда. Само по
   * себе оно не затухает: счётчик считает средневзвешенное по уже собранной
   * истории, и без новых точек ответ не меняется.
   */
  it("обнуляет скорость, когда скролл встал", () => {
    const { store, runtime } = createRuntime(rows(400));

    runtime.setScroll(0);
    jest.advanceTimersByTime(16);
    runtime.setScroll(400);
    jest.advanceTimersByTime(16);
    runtime.setScroll(800);

    expect(store.peek("velocity")).toBeGreaterThan(0);

    // Событий больше нет: список стоит.
    jest.advanceTimersByTime(500);

    expect(store.peek("velocity")).toBe(0);
  });

  /**
   * Жалоба: на инерции вперёд скорость иногда проскакивает в минус, хотя
   * назад список не едет ни разу.
   *
   * Причина — в источнике. Смещение, по которому считается раскладка, склеено
   * из двух: пока JS отстаёт больше чем на полэкрана, вместо события берётся
   * живое смещение UI-потока. В момент, когда JS догоняет, подмена
   * выключается, и применённое смещение возвращается к своим часам — назад на
   * величину бывшего отставания. Движение при этом только вперёд.
   */
  it("не разворачивает скорость, когда JS догоняет UI-поток", () => {
    const store = new ListStore();
    // Отставание JS от UI-потока: сначала больше полэкрана, потом догнал.
    let lag = 900;
    let event = 0;
    const adapter: IScrollAdapter = {
      scrollToEnd: jest.fn(),
      scrollToOffset: jest.fn(),
      getOffset: jest.fn(() => event + lag),
    };
    const runtime = new ListRuntime<IRow>(store, createProps(rows(400)));

    runtime.setAdapter(adapter);
    runtime.setScrollLength(SCROLL_LENGTH);

    const samples: number[] = [];

    for (let step = 0; step < 12; step++) {
      event += 120;
      if (step === 5) lag = 50;
      jest.advanceTimersByTime(16);
      runtime.setScroll(event);
      samples.push(runtime.getVelocity());
    }

    expect(samples.every(value => value >= 0)).toBe(true);
    // Заодно и величина: 120px за 16мс — это 7.5px/мс, а не десятки.
    // Раньше в момент включения подмены счётчик мерил скачок применённого
    // смещения на всю величину отставания и показывал шестьдесят с лишним.
    expect(Math.max(...samples)).toBeLessThan(10);
  });

  it("вызывает подгрузку у конца списка", () => {
    const onEndReached = jest.fn();
    const { runtime } = createRuntime(rows(40), { onEndReached });

    runtime.setScroll(3300);

    expect(onEndReached).toHaveBeenCalledTimes(1);
  });

  /**
   * JS не успел за нативным скроллом, и события пришли пачкой — все далеко
   * позади живого смещения. Направление обязано читаться по самой пачке.
   *
   * Иначе после первой подмены следующее событие выглядит движением назад,
   * подмена не срабатывает, и список откатывается к устаревшему смещению; через
   * событие — снова вперёд. На экране это моргание на месте: контейнеры
   * перепривязываются на каждом проходе, а в кадре мелькает пустота.
   */
  it("не мечется, разбирая очередь устаревших событий", () => {
    const { runtime, adapter } = createRuntime(rows(400));
    const live = 20000;

    (adapter.getOffset as jest.Mock).mockReturnValue(live);

    const seen: number[] = [];

    // Пачка событий из начала списка: каждое следующее чуть дальше предыдущего.
    for (const offset of [1000, 1024, 1048, 1072, 1096]) {
      runtime.setScroll(offset);
      seen.push(runtime.getScroll());
    }

    // Первое событие направления не имеет; дальше список стоит на живом
    // смещении и никуда не откатывается.
    expect(seen).toEqual([1000, live, live, live, live]);
  });

  /**
   * Жалоба: лента грузит первую страницу асинхронно; страница короткая, а
   * подгрузка следующей не уходит, пока список не потянуть.
   *
   * Пока данных нет, список стоит у начала, и начальная кромка «срабатывает» —
   * хотя `onStartReached` у ленты нет. Сработав, она закрывала общий гейт, и
   * конец, вошедший в зону с первой страницей, гейт уже не пропускал.
   */
  it("кромка без обработчика не держит гейт для другой", () => {
    const onEndReached = jest.fn();
    const { runtime } = createRuntime([], { onEndReached });

    // Шапка измерилась, пока данных нет: пороги проверяются у начала списка.
    runtime.setHeaderSize(60);
    runtime.setProps(createProps(rows(2), { onEndReached }));

    expect(onEndReached).toHaveBeenCalledTimes(1);
  });

  /**
   * Жалоба: короткий список, открытый сразу с данными, не просит следующую
   * страницу, пока его не тронуть.
   *
   * Пока доводится стартовая позиция, пороги молчат, а когда она кончилась —
   * их никто не перепроверял: следующая проверка ждала события скролла.
   */
  it("проверяет кромки, когда стартовая позиция доведена", () => {
    const onEndReached = jest.fn();

    createRuntime(rows(2), { onEndReached });

    expect(onEndReached).toHaveBeenCalledTimes(1);
  });

  /**
   * Жалоба: срабатывание пришлось на момент, когда потребитель был занят, и
   * подгрузка пропала; данные потом сменились, а список так и стоит у конца.
   */
  it("повторяет подгрузку, когда данные сменились, а конец всё ещё рядом", () => {
    const onEndReached = jest.fn();
    const { runtime } = createRuntime(rows(2), { onEndReached });

    expect(onEndReached).toHaveBeenCalledTimes(1);

    runtime.setProps(createProps(rows(3), { onEndReached }));

    expect(onEndReached).toHaveBeenCalledTimes(2);
  });

  /**
   * Жалоба: короткая первая страница не догружается без жеста.
   *
   * Пока данных не было, высокая заглушка пустого списка ушла в замер контента
   * как его «шапка и подвал». Пришла первая страница — список считает её
   * высоту вместе с той заглушкой и решает, что до конца далеко. Нативный замер
   * следом исправляет высоту, но пороги по нему не перепроверялись: до
   * следующего жеста подгрузки не было.
   */
  it("перепроверяет кромки, когда нативный замер уточнил высоту контента", () => {
    const onEndReached = jest.fn();
    const { runtime } = createRuntime([], { onEndReached });

    // Пустой список с заглушкой на 600.
    runtime.setContentSize(600);
    runtime.setProps(createProps(rows(2), { onEndReached }));
    onEndReached.mockClear();

    // Заглушка ушла: контент — две строки, экран не заполнен.
    runtime.setContentSize(200);

    expect(onEndReached).toHaveBeenCalledTimes(1);
  });

  it("не вызывает подгрузку во время программного скролла", () => {
    const onEndReached = jest.fn();
    const { runtime, adapter } = createRuntime(rows(40), { onEndReached });

    jest.useFakeTimers();
    globalThis.requestAnimationFrame = (callback: FrameRequestCallback) =>
      setTimeout(() => callback(0), 16) as unknown as number;

    // Далёкая цель: сначала мгновенный переезд поближе, потом ход анимацией.
    runtime.scrollToOffset(3300, true);
    jest.advanceTimersByTime(16 * 4);
    runtime.setScroll(
      (adapter.scrollToOffset as jest.Mock).mock.calls[0][0] as number,
    );
    jest.advanceTimersByTime(16 * 3);
    expect(adapter.scrollToOffset).toHaveBeenLastCalledWith(3300, true);
    runtime.setScroll(3300);

    // Иначе программный переезд к концу немедленно запускает подгрузку.
    expect(onEndReached).not.toHaveBeenCalled();
    jest.useRealTimers();
  });

  it("не откатывает раскладку к догоняющей очереди scroll-events", () => {
    const { runtime, adapter } = createRuntime(rows(104));
    let native = 5700;

    (adapter.getOffset as jest.Mock).mockImplementation(() => native);
    runtime.setScrollLength(741);
    runtime.setScroll(5700);

    // JS отстал больше чем на полэкрана — переходим на живой UI-offset.
    native = 4883.3;
    runtime.setScroll(5604.7);
    expect(runtime.getScroll()).toBe(4883.3);

    // Следующее старое событие уже ближе порога, но всё ещё лежит позади
    // текущего нативного положения. Возвращаться к нему нельзя.
    runtime.setScroll(5238);

    expect(runtime.getScroll()).toBe(4883.3);
  });

  it("двигает нативный скролл через адаптер", () => {
    const { runtime, adapter } = createRuntime();

    runtime.scrollToOffset(300);
    runtime.scrollToEnd();
    land();
    runtime.scrollToIndex({ index: 10 });
    jest.advanceTimersByTime(16 * 8);

    expect(adapter.scrollToOffset).toHaveBeenCalledWith(300, false);
    expect(adapter.scrollToEnd).toHaveBeenCalledWith(false);
    expect(adapter.scrollToOffset).toHaveBeenCalledWith(1000, false);
  });

  it("мгновенный переход к концу сначала монтирует его строки", () => {
    // Скролл применяется сразу, а строки приходят через коммит и монтирование:
    // без предзагрузки пользователь видит два-четыре кадра пустого экрана.
    const { store, runtime, adapter } = createRuntime(rows(400));

    runtime.setContentSize(40000);
    jest.advanceTimersByTime(400);
    runtime.scrollToEnd();

    expect(boundKeys(store)).toContain("k399");
    expect(boundKeys(store)).toContain("k0");
    expect(adapter.scrollToEnd).not.toHaveBeenCalled();

    for (let frame = 0; frame < 6; frame++) nextFrame();

    expect(adapter.scrollToEnd).toHaveBeenCalledTimes(1);
    expect(adapter.scrollToEnd).toHaveBeenCalledWith(false);
  });

  it("доводит scrollToEnd после уточнения высоты контента", () => {
    const { runtime, adapter } = createRuntime();

    runtime.setContentSize(4000);
    runtime.scrollToEnd();
    land();
    // Первый переезд монтирует последние строки, но ещё опирается на их
    // оценочные высоты. Его событие не должно забывать цель «конец».
    runtime.setScroll(3500);
    runtime.setContentSize(4200);

    jest.advanceTimersByTime(50);

    expect(adapter.scrollToEnd).toHaveBeenCalledTimes(2);
    expect(adapter.scrollToEnd).toHaveBeenLastCalledWith(false);
  });

  it("объединяет серию уточнений высоты в одну доводку к концу", () => {
    const { runtime, adapter } = createRuntime();

    runtime.scrollToEnd();
    land();
    runtime.setScroll(3500);
    runtime.setContentSize(4050);
    runtime.setContentSize(4100);
    runtime.setContentSize(4200);

    // Строки измеряются по одной, но нативный скролл не должен повторять их
    // ступеньками: ждём короткого затишья и применяем только последний конец.
    expect(adapter.scrollToEnd).toHaveBeenCalledTimes(1);

    jest.advanceTimersByTime(50);

    expect(adapter.scrollToEnd).toHaveBeenCalledTimes(2);
  });

  it("не возвращает к концу после начала жеста", () => {
    const { runtime, adapter } = createRuntime();

    runtime.scrollToEnd();
    land();
    runtime.onGestureBegin();
    runtime.setContentSize(4200);

    expect(adapter.scrollToEnd).toHaveBeenCalledTimes(1);
  });

  it("ставит элемент в заданное место вьюпорта", () => {
    const { runtime, adapter } = createRuntime();

    runtime.scrollToIndex({ index: 10, viewPosition: 1 });
    jest.advanceTimersByTime(16 * 8);

    // Низ элемента у нижней кромки: 1000 + 100 - 500.
    expect(adapter.scrollToOffset).toHaveBeenCalledWith(600, false);
  });

  // Жалоба: при открытой клавиатуре нажатие на ответ уводило сообщение под неё.
  // Место отсчитывалось от всего вьюпорта, а его низ занят полем ввода.
  describe("низ вьюпорта занят клавиатурой", () => {
    const INSET = 300;

    it.each([
      [
        "по центру видимой части",
        0.5,
        1000 - (SCROLL_LENGTH - INSET - 100) / 2,
      ],
      ["к верхней кромке клавиатуры", 1, 1000 + 100 - (SCROLL_LENGTH - INSET)],
      ["к началу — как и без неё", 0, 1000],
    ])("ставит сообщение %s", (_, viewPosition, expected) => {
      const { runtime, adapter } = createRuntime();

      runtime.setAlignReader(() => ({ inset: INSET, motion: 0 }));
      runtime.scrollToKey({ key: "k10", viewPosition });
      jest.advanceTimersByTime(16 * 8);

      expect(adapter.scrollToOffset).toHaveBeenLastCalledWith(expected, false);
    });

    it("анимированный переход встаёт туда же", () => {
      const { runtime, adapter } = createRuntime();

      runtime.setAlignReader(() => ({ inset: INSET, motion: 0 }));
      runtime.scrollToKey({ key: "k3", viewPosition: 1, animated: true });
      jest.advanceTimersByTime(16 * 30);

      expect(adapter.scrollToOffset).toHaveBeenLastCalledWith(200, true);
    });

    it("отступ читается на момент переезда: клавиатура могла тронуться", () => {
      const { runtime, adapter } = createRuntime();
      let inset = INSET;

      runtime.setAlignReader(() => ({ inset, motion: 0 }));
      runtime.scrollToKey({ key: "k20", viewPosition: 1 });
      inset = 0;
      jest.advanceTimersByTime(16 * 8);

      expect(adapter.scrollToOffset).toHaveBeenLastCalledWith(1600, false);
    });

    it("список открывается на сообщении тоже над полем ввода", () => {
      const { runtime, adapter } = createRuntime(rows(40), {
        initialScroll: { type: "key", key: "k10", viewPosition: 1 },
      });

      runtime.setAlignReader(() => ({ inset: INSET, motion: 0 }));
      runtime.setContentSize(4000 + INSET);
      jest.advanceTimersByTime(16 * 8);

      expect(adapter.scrollToOffset).toHaveBeenLastCalledWith(900, false);
    });

    it("снап притягивает туда же, куда ведёт переход", () => {
      const { runtime, store } = createRuntime(rows(20), {
        snap: { to: [10], align: "end", offset: 0 },
      });

      runtime.setAlignReader(() => ({ inset: INSET, motion: 0 }));
      runtime.onGestureBegin();

      expect(store.peek("snapOffsets")).toEqual([900]);
    });
  });

  it("ставит элемент под шапкой, а не под кромкой вьюпорта", () => {
    const { runtime, adapter } = createRuntime();

    runtime.setHeaderSize(60);
    runtime.scrollToIndex({ index: 10 });
    jest.advanceTimersByTime(16 * 8);

    // Элементы лежат под шапкой: без её высоты элемент уезжает ниже кромки.
    expect(adapter.scrollToOffset).toHaveBeenCalledWith(1060, false);
  });

  it("учитывает шапку и при скролле по ключу", () => {
    const { runtime, adapter } = createRuntime();

    runtime.setHeaderSize(60);
    runtime.scrollToKey({ key: "k10" });
    jest.advanceTimersByTime(16 * 8);

    expect(adapter.scrollToOffset).toHaveBeenCalledWith(1060, false);
  });

  it("отдаёт позицию элемента в координатах контента", () => {
    const { runtime } = createRuntime();

    runtime.setHeaderSize(60);

    expect(runtime.getPositionAtIndex(10)).toBe(1060);
    expect(runtime.getPositionByKey("k10")).toBe(1060);
  });

  it("молчит на скролле к несуществующему индексу", () => {
    const { runtime, adapter } = createRuntime();

    runtime.scrollToIndex({ index: 500 });

    expect(adapter.scrollToOffset).not.toHaveBeenCalled();
  });

  it("разблокирует кромку по направлению жеста", () => {
    const onStartReached = jest.fn();
    const { runtime } = createRuntime(rows(40), { onStartReached });

    // Список открылся у начала — кромка сработала сразу после показа.
    expect(onStartReached).toHaveBeenCalledTimes(1);
    onStartReached.mockClear();

    // Первый вход в зону начала закрывает общий гейт.
    runtime.setScroll(2000);
    jest.advanceTimersByTime(20);
    runtime.setScroll(100);
    expect(onStartReached).toHaveBeenCalledTimes(1);

    runtime.onGestureEnd();
    jest.advanceTimersByTime(20);
    runtime.setScroll(90);
    // Жест идёт к началу списка — начальная кромка разблокируется.
    runtime.onGestureBegin();
    runtime.setScroll(50);

    expect(onStartReached).toHaveBeenCalledTimes(2);
  });

  it("копит скорость по событиям скролла", () => {
    const { runtime } = createRuntime();

    runtime.setScroll(100);
    jest.advanceTimersByTime(20);
    runtime.setScroll(300);

    expect(runtime.getVelocity()).toBeGreaterThan(0);
  });
});

describe("ListRuntime — публикация состояния", () => {
  beforeEach(() => {
    jest.useFakeTimers();
    globalThis.requestAnimationFrame = (callback: FrameRequestCallback) =>
      setTimeout(() => callback(0), 16) as unknown as number;
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it("публикует геометрию контента и границу скролла", () => {
    const { store, runtime } = createRuntime();

    expect(store.peek("totalSize")).toBe(4000);
    expect(store.peek("contentSize")).toBe(4000);
    expect(store.peek("maxScroll")).toBe(3500);

    // Замер контента добавил шапку и подвал — граница уехала вместе с ними.
    runtime.setContentSize(4160);

    expect(store.peek("contentSize")).toBe(4160);
    expect(store.peek("maxScroll")).toBe(3660);
  });

  it("не отдаёт отрицательной границы на коротком контенте", () => {
    const { store } = createRuntime(rows(2));

    expect(store.peek("maxScroll")).toBe(0);
  });

  it("публикует границы видимого диапазона", () => {
    const { store, runtime } = createRuntime();

    runtime.setScroll(1000);

    expect(store.peek("firstVisibleIndex")).toBe(10);
    expect(store.peek("lastVisibleIndex")).toBe(14);
  });

  it("сообщает, что видимых элементов нет", () => {
    const { store, runtime } = createRuntime();

    runtime.setProps(createProps([]));

    expect(store.peek("firstVisibleIndex")).toBe(-1);
    expect(store.peek("lastVisibleIndex")).toBe(-1);
  });

  it("публикует скорость скролла", () => {
    const { store, runtime } = createRuntime();

    runtime.setScroll(100);
    jest.advanceTimersByTime(20);
    runtime.setScroll(300);

    expect(store.peek("velocity")).toBeGreaterThan(0);
    expect(store.peek("velocity")).toBe(runtime.getVelocity());
  });

  it("публикует замеры шапки, подвала и вьюпорта", () => {
    const { store, runtime } = createRuntime();

    runtime.setHeaderSize(60);
    runtime.setFooterSize(40);
    runtime.setScrollSize(390, SCROLL_LENGTH);

    expect(store.peek("headerSize")).toBe(60);
    expect(store.peek("footerSize")).toBe(40);
    expect(store.peek("scrollSize")).toEqual({ width: 390, height: 500 });
  });

  it("не будит подписчиков размера вьюпорта без изменений", () => {
    const { store, runtime } = createRuntime();
    const listener = jest.fn();

    runtime.setScrollSize(390, SCROLL_LENGTH);
    store.listen("scrollSize", listener);
    runtime.setScrollSize(390, SCROLL_LENGTH);

    // Новый объект на каждый замер перерисовывал бы всех, кто его читает.
    expect(listener).not.toHaveBeenCalled();
  });
});

describe("ListRuntime — чтение и адресация по ключу", () => {
  beforeEach(() => {
    jest.useFakeTimers();
    globalThis.requestAnimationFrame = (callback: FrameRequestCallback) =>
      setTimeout(() => callback(0), 16) as unknown as number;
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it("отдаёт размер элемента", () => {
    const { runtime } = createRuntime();

    expect(runtime.getSizeAtIndex(3)).toBe(ITEM_SIZE);
    expect(runtime.getSizeAtIndex(-1)).toBeUndefined();
    expect(runtime.getSizeAtIndex(100)).toBeUndefined();
  });

  it("отдаёт полную высоту контента", () => {
    const { runtime } = createRuntime();

    runtime.setContentSize(4160);

    expect(runtime.getContentSize()).toBe(4160);
  });

  it("адресует элемент ключом, а не индексом", () => {
    const { runtime } = createRuntime();

    expect(runtime.getIndexByKey("k10")).toBe(10);
    expect(runtime.getPositionByKey("k10")).toBe(1000);

    // Подгрузка сверху сдвинула индексы, ключ остался прежним.
    runtime.setProps(createProps([...rows(5, "h"), ...rows(40)]));

    expect(runtime.getIndexByKey("k10")).toBe(15);
    expect(runtime.getPositionByKey("k10")).toBe(1500);
  });

  it("скроллит к элементу по ключу", () => {
    const { runtime, adapter } = createRuntime();

    expect(runtime.scrollToKey({ key: "k10" })).toBe(true);
    jest.advanceTimersByTime(16 * 8);
    expect(adapter.scrollToOffset).toHaveBeenCalledWith(1000, false);
  });

  it("сообщает, что ключа в данных нет", () => {
    const { runtime, adapter } = createRuntime();

    expect(runtime.scrollToKey({ key: "missing" })).toBe(false);
    expect(adapter.scrollToOffset).not.toHaveBeenCalled();
  });
});

describe("ListRuntime — кэш измерений", () => {
  beforeEach(() => {
    jest.useFakeTimers();
    globalThis.requestAnimationFrame = (callback: FrameRequestCallback) =>
      setTimeout(() => callback(0), 16) as unknown as number;
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it("второй список открывается на размерах, измеренных первым", () => {
    const sizeCache = createAnchorListSizeCache();
    const first = createRuntime(rows(40), {
      getFixedItemSize: undefined,
      sizeCache,
    });

    // Первый список ждал замеров: до них строки только оценены.
    expect(first.store.peek("readyToRender")).toBe(false);

    // Замеры по 60: на экран в 500 точек попадают девять строк.
    for (let index = 0; index < 10; index++) {
      first.runtime.setItemSize(`k${index}`, 60);
    }
    nextFrame();

    expect(first.store.peek("readyToRender")).toBe(true);
    first.runtime.dispose();

    // Второй — над тем же кэшем: видимые строки известны, показ сразу, без
    // единого замера.
    const second = createRuntime(rows(40), {
      getFixedItemSize: undefined,
      sizeCache,
    });

    expect(second.store.peek("readyToRender")).toBe(true);
    expect(second.runtime.getPositionAtIndex(6)).toBe(360);
    expect(second.runtime.isItemSizeKnown("k3")).toBe(true);
  });

  it("стартовая позиция по кэшу доводится без ожидания замеров", () => {
    const sizeCache = createAnchorListSizeCache();
    const first = createRuntime(rows(40), {
      getFixedItemSize: undefined,
      sizeCache,
    });

    for (let index = 0; index < 40; index++) {
      first.runtime.setItemSize(`k${index}`, 60);
    }
    nextFrame();
    first.runtime.dispose();

    const second = createRuntime(rows(40), {
      getFixedItemSize: undefined,
      sizeCache,
      initialScroll: { type: "key", key: "k20" },
    });

    (second.adapter.getOffset as jest.Mock).mockReturnValue(1200);
    second.runtime.setContentSize(2400);
    expect(second.adapter.scrollToOffset).toHaveBeenCalledWith(1200, false);

    // Пара кадров доводки — и список показан задолго до страховки: всё, что
    // окажется на экране, известно из кэша, и ждать замеров не нужно.
    nextFrame();
    nextFrame();

    expect(second.store.peek("readyToRender")).toBe(true);
  });
});

describe("ListRuntime — повторное открытие с кэшем размеров", () => {
  beforeEach(() => {
    jest.useFakeTimers();
    globalThis.requestAnimationFrame = (callback: FrameRequestCallback) =>
      setTimeout(() => callback(0), 16) as unknown as number;
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  const HEIGHTS = [56, 84, 120, 68, 160, 92];

  /** Экран переписки: открыть на строке, прокрутить, закрыть. */
  const open = (
    sizeCache: ReturnType<typeof createAnchorListSizeCache>,
    initialScroll: IAnchorListRuntimeProps<IRow>["initialScroll"],
  ) => {
    const { store, runtime, adapter } = createRuntime(rows(1000), {
      drawDistance: 250,
      estimatedItemSize: 92,
      getFixedItemSize: undefined,
      getItemType: (_, index) => (index % 3 === 2 ? "tail" : "message"),
      initialScroll,
      sizeCache,
    });
    let offset = 0;

    (adapter.getOffset as jest.Mock).mockImplementation(() => offset);
    (adapter.scrollToOffset as jest.Mock).mockImplementation((to: number) => {
      offset = to;
      setTimeout(() => runtime.setScroll(to), 16);
    });

    const run = (frames: number) => {
      for (let i = 0; i < frames; i++) {
        for (const key of boundKeys(store)) {
          if (!runtime.isItemSizeKnown(key)) {
            runtime.setItemSize(key, HEIGHTS[Number(key.slice(1)) % 6]!);
          }
        }
        runtime.setContentSize(store.peek("totalSize") ?? 0);
        nextFrame();
      }
    };

    run(150);

    return {
      runtime,
      swipe: (distance: number) => {
        runtime.onGestureBegin();
        for (let passed = 0; passed < distance; passed += 10) {
          offset += 10;
          runtime.setScroll(offset);
          run(1);
        }
        runtime.onGestureEnd();
        run(40);
      },
      firstIndex: () => runtime.getRange().start,
    };
  };

  it("первый жест не уносит ленту на сотню строк", () => {
    // Кэш отдавал размеры, но не среднее: до первого замера все строки выше
    // стояли по оценке из пропа, а он менял её разом у всего списка.
    const cache = createAnchorListSizeCache();
    let list = open(cache, { type: "index", index: 500 });

    for (let visit = 0; visit < 4; visit++) {
      const { key, offset } = list.runtime.getScrollAnchor()!;

      list = open(cache, { type: "key", key, viewOffset: offset });

      const before = list.firstIndex();

      list.swipe(200);
      expect(list.firstIndex() - before).toBeGreaterThanOrEqual(1);
      expect(list.firstIndex() - before).toBeLessThanOrEqual(4);
    }
  });
});

describe("ListRuntime — стартовая позиция и снимок по ключу", () => {
  beforeEach(() => {
    jest.useFakeTimers();
    globalThis.requestAnimationFrame = (callback: FrameRequestCallback) =>
      setTimeout(() => callback(0), 16) as unknown as number;
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it("открывает список на строке по ключу", () => {
    const { runtime, adapter } = createRuntime(rows(40), {
      initialScroll: { type: "key", key: "k10", viewOffset: -50 },
    });

    runtime.setContentSize(4000);

    expect(adapter.scrollToOffset).toHaveBeenCalledWith(1050, false);
  });

  it("открывает список как обычно, когда ключа стартовой позиции нет в данных", () => {
    // Строку удалили между сохранением снимка и открытием. Ждать её нечего:
    // список должен показаться сразу, как без стартовой позиции, а не через
    // полторы секунды страховки.
    const { store, adapter } = createRuntime(rows(40), {
      initialScroll: { type: "key", key: "deleted" },
    });

    expect(adapter.scrollToOffset).not.toHaveBeenCalled();
    expect(store.peek("readyToRender")).toBe(true);
  });

  it("ждёт данных, если ключ стартовой позиции ещё не мог появиться", () => {
    // Пустые данные — это «ещё грузятся»: пришедшая следом страница может
    // содержать ключ, и открыться нужно на нём.
    const { store, runtime, adapter } = createRuntime([], {
      initialScroll: { type: "key", key: "k10" },
    });

    runtime.setContentSize(0);
    expect(store.peek("readyToRender")).toBe(false);

    runtime.setProps(
      createProps(rows(40), { initialScroll: { type: "key", key: "k10" } }),
    );
    runtime.setContentSize(4000);

    expect(adapter.scrollToOffset).toHaveBeenCalledWith(1000, false);
  });

  it("снимает верхнюю строку и её смещение от кромки", () => {
    const { runtime } = createRuntime();

    runtime.setScroll(1050);

    // Строка k10 начинается на 1000 и уходит за кромку на 50 точек.
    expect(runtime.getScrollAnchor()).toEqual({
      key: "k10",
      offset: -50,
      atEnd: false,
    });
  });

  it("отмечает в снимке, что список стоял у конца", () => {
    const { runtime } = createRuntime();

    runtime.setContentSize(4000);
    runtime.setScroll(3500);

    expect(runtime.getScrollAnchor()).toMatchObject({ atEnd: true });
  });

  it("снимает смещение в координатах контента, вместе с шапкой", () => {
    const { runtime } = createRuntime();

    runtime.setHeaderSize(100);
    runtime.setScroll(1050);

    // Под шапкой в 100 точек на 1050 лежит k9 (позиция 1000 в контенте).
    expect(runtime.getScrollAnchor()).toEqual({
      key: "k9",
      offset: -50,
      atEnd: false,
    });
  });

  it("не снимает якоря с пустого списка", () => {
    const { runtime } = createRuntime([]);

    expect(runtime.getScrollAnchor()).toBeUndefined();
  });

  it("возвращает список ровно туда, откуда снят якорь", () => {
    const first = createRuntime();

    first.runtime.setScroll(1234);

    const anchor = first.runtime.getScrollAnchor()!;

    // Между открытиями сверху подгрузилась история: индексы уехали.
    const second = createRuntime([...rows(7, "h"), ...rows(40)], {
      initialScroll: {
        type: "key",
        key: anchor.key,
        viewOffset: anchor.offset,
      },
    });

    second.runtime.setContentSize(4700);

    expect(second.adapter.scrollToOffset).toHaveBeenCalledWith(1934, false);
  });
});

describe("ListRuntime — подсветка строки", () => {
  beforeEach(() => {
    jest.useFakeTimers();
    globalThis.requestAnimationFrame = (callback: FrameRequestCallback) =>
      setTimeout(() => callback(0), 16) as unknown as number;
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it("подсвечивает цель перехода, если она уже на экране", () => {
    const { store, runtime } = createRuntime();

    runtime.scrollToKey({ key: "k2", highlight: true });

    expect(store.peek("highlight")).toMatchObject({ key: "k2" });
  });

  it("подсвечивает цель, когда она доехала до экрана", () => {
    const { store, runtime } = createRuntime();

    runtime.scrollToKey({ key: "k20", animated: true, highlight: true });
    expect(store.peek("highlight")).toBeNull();

    // Переезд дошёл: событие скролла привело диапазон к цели.
    runtime.setScroll(2000);

    expect(store.peek("highlight")).toMatchObject({ key: "k20" });
  });

  it("не подсвечивает без просьбы", () => {
    const { store, runtime } = createRuntime();

    runtime.scrollToKey({ key: "k2" });
    runtime.scrollToIndex({ index: 3 });

    expect(store.peek("highlight")).toBeNull();
  });

  it("жест отменяет подсветку, до которой не доехали", () => {
    const { store, runtime } = createRuntime();

    runtime.scrollToIndex({ index: 20, animated: true, highlight: true });
    runtime.onGestureBegin();
    runtime.setScroll(2000);

    expect(store.peek("highlight")).toBeNull();
  });

  it("подсвечивает строку по ключу без перехода", () => {
    const { store, runtime, adapter } = createRuntime();

    expect(runtime.highlightKey("k1", { duration: 100 })).toBe(true);
    expect(runtime.highlightKey("missing")).toBe(false);
    expect(adapter.scrollToOffset).not.toHaveBeenCalled();
    expect(store.peek("highlight")).toMatchObject({ key: "k1", duration: 100 });

    runtime.clearHighlight();

    expect(store.peek("highlight")).toBeNull();
  });

  it("подсвечивает стартовую позицию после показа списка", () => {
    const { store, runtime, adapter } = createRuntime(rows(40), {
      initialScroll: { type: "key", key: "k10", highlight: true },
    });

    (adapter.getOffset as jest.Mock).mockReturnValue(1000);
    runtime.setContentSize(4000);
    nextFrame();
    nextFrame();

    expect(store.peek("readyToRender")).toBe(true);
    // Пока список был скрыт, подсвечивать было нечего: сигнал ждал показа.
    runtime.setScroll(1000);

    expect(store.peek("highlight")).toMatchObject({ key: "k10" });
  });
});

describe("ListRuntime — зазор между строками", () => {
  beforeEach(() => {
    jest.useFakeTimers();
    globalThis.requestAnimationFrame = (callback: FrameRequestCallback) =>
      setTimeout(() => callback(0), 16) as unknown as number;
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it("кладёт зазор между слотами, а не в них", () => {
    const { store, runtime } = createRuntime(rows(40), { gap: 10 });

    expect(runtime.getPositionAtIndex(1)).toBe(110);
    expect(runtime.getSizeAtIndex(1)).toBe(100);
    expect(store.peek("containerItemSize0")).toBe(100);
    // 40 строк по 100 и 39 зазоров по 10.
    expect(store.peek("totalSize")).toBe(4390);
  });

  it("держит видимую строку на месте, когда зазор перед ней сменился", () => {
    // Зазор — свойство пары: подгрузка сверху делает бывшую первую строку
    // не первой, и перед ней появляется зазор. Компенсация обязана это
    // отработать, как обычную смену раскладки выше вьюпорта.
    const { runtime, store } = createRuntime(rows(40), {
      gap: 10,
      maintainVisibleContentPositionData: true,
    });

    runtime.setContentSize(4390);
    runtime.setScroll(1000);
    rest();
    runtime.setProps(
      createProps([...rows(5, "h"), ...rows(40)], {
        gap: 10,
        maintainVisibleContentPositionData: true,
      }),
    );

    // Пять строк по 100 и пять зазоров по 10 легли выше.
    expect(store.peek("scrollAdjust")).toBe(550);
    expect(runtime.getScroll()).toBe(1550);
  });
});

describe("ListRuntime — прочее", () => {
  beforeEach(() => {
    jest.useFakeTimers();
    globalThis.requestAnimationFrame = (callback: FrameRequestCallback) =>
      setTimeout(() => callback(0), 16) as unknown as number;
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it("показывает список, когда видимая часть измерена", () => {
    const { store } = createRuntime();

    expect(store.peek("readyToRender")).toBe(true);
  });

  it("не показывает список с неизмеренными строками", () => {
    const { store } = createRuntime(rows(40), { getFixedItemSize: undefined });

    expect(store.peek("readyToRender")).toBe(false);
  });

  it("показывает список по страховке, если измерений не пришло", () => {
    const { store } = createRuntime(rows(40), { getFixedItemSize: undefined });

    jest.advanceTimersByTime(150);

    expect(store.peek("readyToRender")).toBe(true);
  });

  it("публикует прилипший якорь", () => {
    const { store, runtime } = createRuntime(rows(40), {
      sticky: [{ edge: "start", indices: [0, 10, 20] }],
    });

    runtime.setScroll(1200);

    expect(store.peek("activeStickyStartIndex")).toBe(10);
    // Якорь держится смонтированным, даже уйдя за буфер.
    expect(boundKeys(store)).toContain("k10");
  });

  it("открывает список над нижней распоркой", () => {
    const store = new ListStore();
    const adapter: IScrollAdapter = {
      scrollToEnd: jest.fn(),
      scrollToOffset: jest.fn(),
      getOffset: jest.fn(() => 0),
    };
    const runtime = new ListRuntime<IRow>(
      store,
      createProps(rows(40), { initialScroll: { type: "end" } }),
    );

    runtime.setAdapter(adapter);
    runtime.setScrollLength(SCROLL_LENGTH);
    // Подвал-распорка под панель ввода приходит замером контента.
    runtime.setContentSize(4080);
    nextFrame();

    // Последняя строка обязана встать над панелью, а не под ней.
    expect(adapter.scrollToOffset).toHaveBeenLastCalledWith(3580, false);
  });

  it("ждёт замер подвала, даже если он опоздал на кадр", () => {
    const store = new ListStore();
    const adapter: IScrollAdapter = {
      scrollToEnd: jest.fn(),
      scrollToOffset: jest.fn(),
      getOffset: jest.fn(() => 0),
    };
    const runtime = new ListRuntime<IRow>(
      store,
      createProps(rows(40), { initialScroll: { type: "end" } }),
    );

    runtime.setAdapter(adapter);
    runtime.setScrollLength(SCROLL_LENGTH);
    // Замер контента приходит от ScrollView и вполне может опоздать: до него
    // конец списка считается по одной сумме элементов, без распорки.
    nextFrame();
    runtime.setContentSize(4080);
    nextFrame();

    expect(adapter.scrollToOffset).toHaveBeenLastCalledWith(3580, false);
  });

  it("держит верхнюю строку на месте при подгрузке с разделителями дат", () => {
    // Стенд повторяет чат: разделители дат живут в тех же данных, а их ключ
    // считается от дня — при подгрузке того же дня такой разделитель уезжает
    // вверх, оставаясь тем же элементом.
    const dateRow = (day: string): IRow => ({ id: `d-${day}`, size: 44 });
    const message = (seq: number): IRow => ({ id: `m${seq}`, size: 100 });
    const messagesFrom = (from: number, count: number): IRow[] =>
      Array.from({ length: count }, (_, index) => message(from + index));

    const before: IRow[] = [dateRow("x"), ...messagesFrom(100, 40)];
    const after: IRow[] = [
      dateRow("w"),
      ...messagesFrom(60, 20),
      dateRow("x"),
      ...messagesFrom(80, 20),
      ...messagesFrom(100, 40),
    ];

    const store = new ListStore();
    const adapter: IScrollAdapter = {
      scrollToEnd: jest.fn(),
      scrollToOffset: jest.fn(),
      getOffset: jest.fn(() => 0),
    };
    const options: Partial<IAnchorListRuntimeProps<IRow>> = {
      getFixedItemSize: undefined,
      maintainVisibleContentPositionData: true,
      maintainVisibleContentPositionSize: true,
    };
    const runtime = new ListRuntime<IRow>(
      store,
      createProps(before, {
        ...options,
        sticky: [{ edge: "start", indices: [0] }],
      }),
    );

    const measureAll = (data: IRow[]) => {
      for (const row of data) runtime.setItemSize(row.id, row.size);
      nextFrame();
    };

    runtime.setAdapter(adapter);
    runtime.setScrollLength(SCROLL_LENGTH);
    measureAll(before);

    // Верх списка: ровно там срабатывает подгрузка предыдущей страницы.
    runtime.setScroll(44);

    const screenTop = () =>
      (runtime.getPositionByKey("m100") ?? 0) - runtime.getScroll();
    const expected = screenTop();

    runtime.setProps(
      createProps(after, {
        ...options,
        sticky: [{ edge: "start", indices: [0, 21] }],
      }),
    );
    measureAll(after);

    // Строка, на которую смотрел пользователь, обязана остаться на месте.
    expect(screenTop()).toBeCloseTo(expected, 0);
  });

  it("не опирается на прилипающую дату при подгрузке того же дня", () => {
    // День продолжается сверху: разделитель остаётся тем же элементом, но
    // между ним и сообщением, на которое смотрит пользователь, встаёт целая
    // пачка. Держать на месте разделитель — значит увезти сообщение.
    const dateRow = (day: string): IRow => ({ id: `d-${day}`, size: 44 });
    const message = (seq: number): IRow => ({ id: `m${seq}`, size: 100 });
    const messagesFrom = (from: number, count: number): IRow[] =>
      Array.from({ length: count }, (_, index) => message(from + index));

    const before: IRow[] = [dateRow("x"), ...messagesFrom(100, 40)];
    const after: IRow[] = [
      dateRow("w"),
      ...messagesFrom(60, 20),
      dateRow("x"),
      ...messagesFrom(80, 20),
      ...messagesFrom(100, 40),
    ];

    const store = new ListStore();
    const adapter: IScrollAdapter = {
      scrollToEnd: jest.fn(),
      scrollToOffset: jest.fn(),
      getOffset: jest.fn(() => 0),
    };
    const options: Partial<IAnchorListRuntimeProps<IRow>> = {
      getFixedItemSize: undefined,
      maintainVisibleContentPositionData: true,
      maintainVisibleContentPositionSize: true,
    };
    const runtime = new ListRuntime<IRow>(
      store,
      createProps(before, {
        ...options,
        sticky: [{ edge: "start", indices: [0] }],
      }),
    );

    const measureAll = (data: IRow[]) => {
      for (const row of data) runtime.setItemSize(row.id, row.size);
      nextFrame();
    };

    runtime.setAdapter(adapter);
    runtime.setScrollLength(SCROLL_LENGTH);
    measureAll(before);

    // Разделитель целиком во вьюпорте — именно тогда он и попадает в якоря.
    runtime.setScroll(0);

    const screenTop = () =>
      (runtime.getPositionByKey("m100") ?? 0) - runtime.getScroll();
    const expected = screenTop();

    runtime.setProps(
      createProps(after, {
        ...options,
        sticky: [{ edge: "start", indices: [0, 21] }],
      }),
    );
    measureAll(after);

    expect(screenTop()).toBeCloseTo(expected, 0);
  });

  it("учитывает вклад шапки в высоту контента", () => {
    const { runtime } = createRuntime();

    runtime.setContentSize(4060);
    runtime.setScroll(3560);

    // Без учёта шапки список считал бы, что скролл ушёл за конец контента.
    expect(runtime.getRange().end).toBe(39);
  });

  it("уведомляет о видимых элементах", () => {
    const onViewableItemsChanged = jest.fn();
    const { runtime } = createRuntime(rows(40), {
      viewabilityPairs: [
        { config: { itemVisiblePercentThreshold: 50 }, onViewableItemsChanged },
      ],
    });

    runtime.setScroll(1000);

    expect(onViewableItemsChanged).toHaveBeenCalled();
  });

  it("снимает таймеры и ожидания при размонтировании", () => {
    const { runtime } = createRuntime(rows(40), {
      getFixedItemSize: undefined,
    });

    runtime.scrollToOffset(300, true);
    runtime.dispose();

    expect(jest.getTimerCount()).toBe(0);
  });
});

describe("ListRuntime — подрезка у кромки", () => {
  beforeEach(() => {
    jest.useFakeTimers();
    globalThis.requestAnimationFrame = (callback: FrameRequestCallback) =>
      setTimeout(() => callback(0), 16) as unknown as number;
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it("не подрезает строку сразу за кадром, пока список движется", () => {
    // На броске она попадает в кадр раньше, чем до неё дойдёт пересчёт:
    // подрезанное содержимое успело бы мелькнуть обрезанным.
    const { store, runtime } = createRuntime(rows(40), { drawDistance: 250 });

    runtime.setScroll(10);

    // Вьюпорт 10…510, запас подрезки — половина буфера, до 635: строка 6
    // начинается на 600 и в него попадает.
    expect(clippedByKey(store, "k6")).toBe(false);
  });

  it("подрезает строку дальше запаса", () => {
    const { store, runtime } = createRuntime(rows(40), { drawDistance: 250 });

    runtime.setScroll(10);

    // Строка 7 начинается на 700, а подрезка снимается только до 635.
    expect(clippedByKey(store, "k7")).toBe(true);
  });

  /**
   * Жалоба: строка выше вьюпорта выросла — и на экране мелькнуло поверх
   * видимых строк.
   *
   * Между тем, как React отрисовал строку новой высотой, и тем, как список
   * узнал эту высоту замером, проходит кадр. В этом кадре строка нарисована
   * выше, чем отведённое ей место, и разница вылезает за её границы — вниз, в
   * кадр. Запас подрезки заведён ради броска: там строка въезжает в кадр раньше
   * пересчёта, и подрезанной её видно. Пока список стоит, въезжать нечему, а
   * запас как раз и оставляет наползанию дорогу.
   *
   * При заранее известных высотах этого не бывает: размер приходит вместе с
   * данными, и расхождению взяться неоткуда.
   */
  it("подрезает строку вплотную за кадром, когда список стоит", () => {
    const { store, runtime } = createRuntime(rows(40), { drawDistance: 250 });

    runtime.setScroll(10);
    expect(clippedByKey(store, "k6")).toBe(false);

    // Скролл встал: событий больше нет.
    jest.advanceTimersByTime(500);

    expect(clippedByKey(store, "k6")).toBe(true);
  });
});

describe("ListRuntime — снап", () => {
  beforeEach(() => {
    jest.useFakeTimers();
    globalThis.requestAnimationFrame = (callback: FrameRequestCallback) =>
      setTimeout(() => callback(0), 16) as unknown as number;
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it("без снапа точек нет", () => {
    const { store } = createRuntime(rows(10));

    expect(store.peek("snapOffsets")).toBeUndefined();
  });

  it("публикует точки по раскладке", () => {
    const { store } = createRuntime(rows(10), {
      snap: { to: [0, 2, 4], align: "start", offset: 0 },
    });

    expect(store.peek("snapOffsets")).toEqual([0, 200, 400]);
  });

  it("выбирает строки условием по элементу", () => {
    const { store } = createRuntime(rows(10), {
      snap: { to: (_, index) => index % 3 === 0, align: "start", offset: 0 },
    });

    // Строка 9 — за пределом скролла 500 и сливается с ним.
    expect(store.peek("snapOffsets")).toEqual([0, 300, 500]);
  });

  /**
   * Жалоба: снап промахивается по строкам, которые измерились после
   * открытия списка.
   *
   * Точки считались в рендере компонента списка, а замеры его не
   * перерисовывают: нативный слой притягивал к оценочным позициям.
   */
  it("обновляет точки после замера, пока список стоит", () => {
    const { store, runtime } = createRuntime(rows(40), {
      getFixedItemSize: undefined,
      snap: { to: [0, 1, 2], align: "start", offset: 0 },
    });

    runtime.setItemSize("k0", 60);
    nextFrame();

    // Незамеренные строки того же типа считаются по среднему — тоже 60.
    expect(store.peek("snapOffsets")).toEqual([0, 60, 120]);
  });

  /**
   * На броске замеры идут каждый кадр, а нативный слой читает точки только в
   * конце жеста: публиковать их в полёте — перерисовывать ScrollView впустую.
   */
  it("в полёте точки не публикует, а в начале жеста — публикует", () => {
    const { store, runtime } = createRuntime(rows(40), {
      getFixedItemSize: undefined,
      snap: { to: [0, 1, 2], align: "start", offset: 0 },
    });

    runtime.setScroll(100);
    runtime.setItemSize("k0", 60);
    nextFrame();

    expect(store.peek("snapOffsets")).toEqual([0, 100, 200]);

    runtime.onGestureBegin();

    // Незамеренные строки того же типа считаются по среднему — тоже 60.
    expect(store.peek("snapOffsets")).toEqual([0, 60, 120]);
  });

  it("не пересоздаёт набор точек, когда они не изменились", () => {
    const { store, runtime } = createRuntime(rows(10), {
      snap: { to: [0, 2], align: "start", offset: 0 },
    });
    const before = store.peek("snapOffsets");

    runtime.onGestureBegin();

    expect(store.peek("snapOffsets")).toBe(before);
  });
});

describe("ListRuntime — переход без анимации", () => {
  beforeEach(() => {
    jest.useFakeTimers();
    globalThis.requestAnimationFrame = (callback: FrameRequestCallback) =>
      setTimeout(() => callback(0), 16) as unknown as number;
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it("сначала монтирует строки цели и только потом двигает скролл", () => {
    const { store, runtime, adapter } = createRuntime();

    runtime.scrollToIndex({ index: 20 });

    // Скролл, уехавший раньше строк, показывает пустой экран, пока до них не
    // дойдёт отрисовка: на устройстве это три кадра фоном списка.
    expect(adapter.scrollToOffset).not.toHaveBeenCalled();
    expect(boundKeys(store)).toEqual(
      expect.arrayContaining(["k20", "k21", "k22", "k23", "k24"]),
    );

    nextFrame();
    nextFrame();

    expect(adapter.scrollToOffset).toHaveBeenCalledWith(2000, false);
  });

  it("не снимает видимые строки, пока скролл ещё не уехал", () => {
    const { store, runtime } = createRuntime();

    runtime.scrollToIndex({ index: 20 });

    // Иначе пустым становится уже текущий экран.
    expect(boundKeys(store)).toEqual(
      expect.arrayContaining(["k0", "k1", "k2", "k3", "k4"]),
    );
  });

  it("ставит цель по замерам, пришедшим до переезда", () => {
    // Размер известен заранее у всех, кроме цели: её высоту даст только замер.
    const { runtime, adapter } = createRuntime(rows(40), {
      getFixedItemSize: item => (item.id === "k20" ? undefined : item.size),
    });

    runtime.scrollToIndex({ index: 20, viewPosition: 1 });
    // Строка цели отрисовалась и измерилась выше оценки.
    runtime.setItemSize("k20", 150);
    jest.advanceTimersByTime(16 * 8);

    // Низ строки у нижней кромки: 2000 + 150 - 500, а не по оценке 1600.
    expect(adapter.scrollToOffset).toHaveBeenLastCalledWith(1650, false);
    expect(adapter.scrollToOffset).toHaveBeenCalledTimes(1);
  });

  it("не ждёт дольше нескольких кадров, если замеры не пришли", () => {
    const { runtime, adapter } = createRuntime(rows(40), {
      getFixedItemSize: undefined,
    });

    runtime.scrollToIndex({ index: 20 });
    jest.advanceTimersByTime(16 * 8);

    expect(adapter.scrollToOffset).toHaveBeenCalledTimes(1);
  });

  it("переход внутри смонтированного запаса выполняется сразу", () => {
    const { runtime, adapter } = createRuntime(rows(40), { drawDistance: 300 });

    runtime.scrollToIndex({ index: 1 });

    expect(adapter.scrollToOffset).toHaveBeenCalledWith(100, false);
  });

  it("жест отменяет переход, который ещё не начался", () => {
    const { runtime, adapter } = createRuntime();

    runtime.scrollToIndex({ index: 20 });
    runtime.onGestureBegin();
    jest.advanceTimersByTime(16 * 8);

    expect(adapter.scrollToOffset).not.toHaveBeenCalled();
  });

  it("анимированный переход отменяет ещё не начавшийся прыжок", () => {
    const { runtime, adapter } = createRuntime(rows(40), { drawDistance: 300 });

    runtime.scrollToIndex({ index: 30 });
    runtime.scrollToIndex({ index: 2, animated: true });
    jest.advanceTimersByTime(16 * 10);

    expect((adapter.scrollToOffset as jest.Mock).mock.calls).toEqual([
      [200, true],
    ]);
  });

  it("прыжок к началу догружает историю, не дожидаясь жеста", () => {
    // Раскладка ждёт на месте раньше события, и оно ничего не двигает — а
    // подгрузка до него закрыта самим переездом.
    const onStartReached = jest.fn();
    const { runtime, adapter } = createRuntime(rows(40), { onStartReached });

    (adapter.getOffset as jest.Mock).mockReturnValue(2000);
    runtime.setScroll(2000);
    rest();
    onStartReached.mockClear();
    runtime.scrollToIndex({ index: 0 });
    for (let i = 0; i < 6 && runtime.getScroll() !== 0; i++) nextFrame();
    expect(onStartReached).not.toHaveBeenCalled();
    (adapter.getOffset as jest.Mock).mockReturnValue(0);
    runtime.setScroll(0);

    expect(onStartReached).toHaveBeenCalledTimes(1);
  });

  it("палец сразу после прыжка ведёт ленту и назад, к прежнему месту", () => {
    // События старого места после прыжка отсеиваются — но не движение пальца.
    const { runtime, adapter } = createRuntime(rows(40));
    const scrollTo = (offset: number) => {
      (adapter.getOffset as jest.Mock).mockReturnValue(offset);
      runtime.setScroll(offset);
    };

    scrollTo(1600);
    rest();
    runtime.scrollToIndex({ index: 24 });
    for (let i = 0; i < 6 && runtime.getScroll() !== 2400; i++) nextFrame();
    expect(runtime.getScroll()).toBe(2400);

    scrollTo(1700);
    expect(runtime.getScroll()).toBe(2400);
    scrollTo(2400);
    runtime.onGestureBegin();
    scrollTo(2200);
    // Ближе к прежнему месту, чем к цели, — но это уже палец.
    scrollTo(1900);

    expect(runtime.getScroll()).toBe(1900);
  });

  it("прыжок ждёт, пока его строки дойдут до экрана, но не дольше", () => {
    const { runtime, adapter } = createRuntime(rows(40));
    const frames = (key: number) => {
      (adapter.scrollToOffset as jest.Mock).mockClear();
      runtime.scrollToIndex({ index: key });
      for (let frame = 1; frame <= 10; frame++) {
        nextFrame();
        if ((adapter.scrollToOffset as jest.Mock).mock.calls.length > 0) {
          return frame;
        }
      }

      return Infinity;
    };

    expect(frames(20)).toBe(2);
  });

  it("прыжок ждёт замеров своих строк — и не дольше шести кадров", () => {
    // Показанные по оценке, они тут же переложились бы на глазах.
    const jumpedAt = (measuredAt: number) => {
      const { runtime, adapter, store } = createRuntime(rows(40), {
        getFixedItemSize: undefined,
      });

      runtime.scrollToIndex({ index: 20 });
      for (let frame = 1; frame <= 10; frame++) {
        if (frame === measuredAt) {
          boundKeys(store).forEach(key => runtime.setItemSize(key, ITEM_SIZE));
        }
        nextFrame();
        if ((adapter.scrollToOffset as jest.Mock).mock.calls.length > 0) {
          return frame;
        }
      }

      return Infinity;
    };

    expect(jumpedAt(4)).toBe(4);
    expect(jumpedAt(Infinity)).toBe(6);
  });

  it("доезд после дальнего прыжка начинается, когда прыжок дошёл до экрана", () => {
    // Начатая раньше, анимация шла бы от прежнего места.
    const { runtime, adapter } = createRuntime(rows(400));
    const calls = (adapter.scrollToOffset as jest.Mock).mock.calls;

    runtime.scrollToIndex({ index: 300, animated: true });
    while (calls.length < 1) nextFrame();
    nextFrame();
    expect(calls).toHaveLength(1);
    nextFrame();
    expect(calls).toHaveLength(2);
  });

  it("замеры у прежнего места, пришедшие к самому прыжку, цель не уводят", () => {
    const { runtime, adapter, store } = createRuntime(rows(1000), {
      getFixedItemSize: undefined,
      maintainVisibleContentPositionData: true,
      maintainVisibleContentPositionSize: true,
    });
    const native = { offset: 3000, adjusted: 0 };

    (adapter.getOffset as jest.Mock).mockImplementation(() => native.offset);
    (adapter.scrollToOffset as jest.Mock).mockImplementation((to: number) => {
      native.offset = to;
    });
    store.listen("scrollAdjust", value => {
      native.offset += value - native.adjusted;
      native.adjusted = value;
    });
    runtime.setScroll(3000);
    for (let i = 0; i < 20; i++) {
      boundKeys(store).forEach(key => runtime.setItemSize(key, ITEM_SIZE));
      nextFrame();
    }
    runtime.scrollToKey({ key: "k500", viewPosition: 0 });
    for (let i = 0; i < 10; i++) {
      if (native.offset < 10000) runtime.setItemSize("k2", 150 + i * 20);
      nextFrame();
    }
    runtime.setScroll(native.offset);
    rest();

    expect(runtime.getPositionByKey("k500")! - native.offset).toBeCloseTo(0, 0);
  });

  it("новый переход заменяет отложенный", () => {
    const { runtime, adapter } = createRuntime();

    runtime.scrollToIndex({ index: 20 });
    runtime.scrollToIndex({ index: 30 });
    jest.advanceTimersByTime(16 * 8);

    expect(adapter.scrollToOffset).toHaveBeenCalledTimes(1);
    expect(adapter.scrollToOffset).toHaveBeenCalledWith(3000, false);
  });

  describe("строка, к которой перешли, остаётся на месте", () => {
    const land = () => {
      const created = createRuntime(rows(40), { getFixedItemSize: undefined });
      const { runtime } = created;

      // Список показан: первый экран измерен.
      for (let index = 0; index < 6; index++) {
        runtime.setItemSize(`k${index}`, 100);
      }
      nextFrame();
      runtime.scrollToIndex({ index: 20 });
      for (let index = 20; index < 26; index++) {
        runtime.setItemSize(`k${index}`, 100);
      }
      nextFrame();
      nextFrame();
      runtime.setScroll(2000);

      return created;
    };

    it("пока доезжают замеры строк выше неё", () => {
      const { store, runtime, adapter } = land();

      expect(adapter.scrollToOffset).toHaveBeenCalledWith(2000, false);

      // Строки над целью монтируются после переезда, и их оценки расходятся
      // с замером: без компенсации цель уезжает на разницу у всех на глазах.
      runtime.setItemSize("k18", 200);
      nextFrame();

      expect(store.peek("scrollAdjust")).toBe(100);
    });

    it("но не после жеста", () => {
      const { store, runtime } = land();

      runtime.onGestureBegin();
      runtime.setItemSize("k18", 200);
      nextFrame();

      expect(store.peek("scrollAdjust")).toBe(0);
    });

    it("просит нативный слой держать позицию на время окна", () => {
      const { store, runtime } = land();

      // Компенсацию выполняет ScrollView, а без пропа удержания она у него
      // выключена: ядро посчитало бы сдвиг, а на экране не сдвинулось бы ничего.
      expect(store.peek("holdPosition")).toBe(true);

      jest.advanceTimersByTime(2000);
      expect(store.peek("holdPosition")).toBe(false);

      runtime.scrollToIndex({ index: 30 });
      jest.advanceTimersByTime(16 * 8);
      expect(store.peek("holdPosition")).toBe(true);

      runtime.onGestureBegin();
      expect(store.peek("holdPosition")).toBe(false);
    });

    it("держит, пока замеры над целью продолжают приходить", () => {
      const { store, runtime } = land();

      // Строки запаса домонтируются, когда скролл встал, — позже первого окна.
      for (let step = 0; step < 4; step++) {
        jest.advanceTimersByTime(300);
        runtime.setItemSize(`k${17 - step}`, 150);
      }
      nextFrame();

      expect(store.peek("holdPosition")).toBe(true);
      expect(store.peek("scrollAdjust")).toBe(200);
    });

    it("и не дольше короткого окна после переезда", () => {
      const { store, runtime } = land();

      jest.advanceTimersByTime(2000);
      runtime.setItemSize("k18", 200);
      nextFrame();

      expect(store.peek("scrollAdjust")).toBe(0);
    });
  });
});

describe("ListRuntime — дальний анимированный переход", () => {
  beforeEach(() => {
    jest.useFakeTimers();
    globalThis.requestAnimationFrame = (callback: FrameRequestCallback) =>
      setTimeout(() => callback(0), 16) as unknown as number;
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it("прыгает к цели и доезжает последние полтора экрана анимацией", () => {
    const { runtime, adapter } = createRuntime(rows(400));

    runtime.scrollToIndex({ index: 300, animated: true });
    jest.advanceTimersByTime(16 * 8);

    // Анимация через сотни экранов обгоняет любую отрисовку: весь путь — фон
    // списка. Видна только последняя часть пути, и она успевает рисоваться.
    expect(adapter.scrollToOffset).toHaveBeenNthCalledWith(1, 29250, false);

    runtime.setScroll(29250);
    jest.advanceTimersByTime(16 * 2);

    expect(adapter.scrollToOffset).toHaveBeenNthCalledWith(2, 30000, true);
  });

  it("назад — так же, с другой стороны цели", () => {
    const { runtime, adapter } = createRuntime(rows(400));

    runtime.setScroll(35000);
    jest.advanceTimersByTime(200);
    runtime.scrollToIndex({ index: 10, animated: true });
    jest.advanceTimersByTime(16 * 8);

    expect(adapter.scrollToOffset).toHaveBeenNthCalledWith(1, 1750, false);
  });

  it("близкую цель доводит одной анимацией", () => {
    const { runtime, adapter } = createRuntime(rows(400));

    runtime.scrollToIndex({ index: 8, animated: true });

    expect(adapter.scrollToOffset).toHaveBeenCalledTimes(1);
    expect(adapter.scrollToOffset).toHaveBeenCalledWith(800, true);
  });

  it("к далёкому концу — тоже прыжком и анимацией", () => {
    const { runtime, adapter } = createRuntime(rows(400));

    runtime.setContentSize(40000);
    runtime.scrollToEnd(true);
    jest.advanceTimersByTime(16 * 8);

    expect(adapter.scrollToOffset).toHaveBeenNthCalledWith(1, 38750, false);

    runtime.setScroll(38750);
    jest.advanceTimersByTime(16 * 2);

    expect(adapter.scrollToEnd).toHaveBeenCalledWith(true);
  });

  describe("через неизмеренные строки", () => {
    const REAL = 140;

    /** Чат, открытый в середине: ниже экрана ничего ещё не измерено. */
    const openAt = (
      index: number,
      overrides: Partial<IAnchorListRuntimeProps<IRow>> = {},
      {
        real = () => REAL,
        eventDelay = 8,
      }: { real?: (index: number) => number; eventDelay?: number } = {},
    ) => {
      const { store, runtime, adapter } = createRuntime(rows(60), {
        getFixedItemSize: undefined,
        drawDistance: 200,
        initialScroll: { type: "index", index },
        maintainVisibleContentPositionData: true,
        maintainVisibleContentPositionSize: true,
        ...overrides,
      });
      let offset = 0;
      let reported = 0;

      (adapter.getOffset as jest.Mock).mockImplementation(() => offset);
      (adapter.scrollToOffset as jest.Mock).mockImplementation(
        (to: number, animated: boolean) => {
          if (animated) {
            offset = Math.min(to, store.peek("maxScroll") ?? to);

            return;
          }
          offset = Math.min(to, store.peek("maxScroll") ?? to);
          setTimeout(() => runtime.setScroll(offset), eventDelay);
        },
      );

      (adapter.scrollToEnd as jest.Mock).mockImplementation(() => {
        offset = store.peek("maxScroll") ?? 0;
      });

      const run = (frames: number) => {
        for (let i = 0; i < frames; i++) {
          for (const key of boundKeys(store))
            runtime.setItemSize(key, real(Number(key.slice(1))));
          nextFrame();

          const height = store.peek("totalSize") ?? 0;

          // Только при смене, как на устройстве: лишний замер освежил бы то,
          // что там остаётся устаревшим.
          if (height !== reported) runtime.setContentSize(height);
          reported = height;
        }
      };
      const unmeasured = (from: number) =>
        Array.from({ length: 60 - from }, (_, i) => `k${from + i}`).filter(
          key => !runtime.isItemSizeKnown(key),
        );

      run(60);

      const insert = (at: number, count: number) => {
        const data = rows(60);

        runtime.setProps(
          createProps(
            [...data.slice(0, at), ...rows(count, "new"), ...data.slice(at)],
            {
              getFixedItemSize: undefined,
              drawDistance: 200,
              initialScroll: { type: "index", index },
              maintainVisibleContentPositionData: true,
              maintainVisibleContentPositionSize: true,
              ...overrides,
            },
          ),
        );
      };

      return { store, runtime, adapter, run, unmeasured, insert };
    };

    it.each([
      ["близкого", 50],
      ["далёкого", 5],
    ])("до %s конца — один ход к точному месту", (_, start) => {
      // Меряй их по дороге — конец уезжал бы от анимации: лента почти вставала и
      // ехала второй раз.
      const list = openAt(start);
      let left: string[] | undefined;

      const move = (
        list.adapter.scrollToEnd as jest.Mock
      ).getMockImplementation();

      (list.adapter.scrollToEnd as jest.Mock).mockImplementation(() => {
        const from = list.runtime.getRange().start;

        left = list.unmeasured(from);
        move?.();
      });
      list.runtime.scrollToEnd(true);
      list.run(16);

      expect(list.adapter.scrollToEnd).toHaveBeenCalledTimes(1);
      expect(left).toEqual([]);

      // Путь остаётся смонтированным, пока лента по нему едет.
      const bound = boundKeys(list.store);

      expect(bound).toContain("k59");
    });

    it("измеренный путь остаётся смонтированным, пока лента не встанет", () => {
      const list = openAt(5);

      list.runtime.scrollToKey({ key: "k14", animated: true });
      while (
        !(list.adapter.scrollToOffset as jest.Mock).mock.calls.some(
          call => call[1],
        )
      ) {
        list.run(1);
      }

      const start = list.runtime.getScroll();

      // Лента тронулась, и тут же пришли сообщения: под них забрали бы
      // контейнеры самых дальних строк — тех, к которым она едет.
      list.runtime.setScroll(start + 20);
      list.insert(6, 8);
      expect(boundKeys(list.store)).toEqual(
        expect.arrayContaining(["k10", "k12", "k14"]),
      );
    });

    it("до строки — тоже", () => {
      const list = openAt(10);

      list.runtime.scrollToKey({ key: "k18", animated: true });
      list.run(16);

      const animated = (
        list.adapter.scrollToOffset as jest.Mock
      ).mock.calls.filter(call => call[1]);

      expect(animated).toEqual([[list.runtime.getPositionByKey("k18"), true]]);
      expect(
        list.unmeasured(0).filter(key => {
          const index = Number(key.slice(1));

          return index >= 10 && index <= 18;
        }),
      ).toEqual([]);
    });

    it.each([
      ["близкого", 8],
      ["далёкого", 40],
    ])("до %s начала — тоже, и встаёт в самом верху", (_, start) => {
      // Без подготовки лента летела через неизмеренное, а замеры по дороге
      // отодвигали начало: ход кончался, не доехав до него.
      const list = openAt(start);

      list.runtime.scrollToOffset(0, true);
      list.run(16);

      const animated = (
        list.adapter.scrollToOffset as jest.Mock
      ).mock.calls.filter(call => call[1]);

      expect(animated).toEqual([[0, true]]);
      expect(
        ["k0", "k4", "k7", "k8", "k9"].filter(
          key => !list.runtime.isItemSizeKnown(key),
        ),
      ).toEqual([]);
    });

    const LEAVES: [string, (list: ReturnType<typeof openAt>) => void][] = [
      ["в начало", list => list.runtime.scrollToOffset(0, true)],
      [
        "к далёкой строке",
        list => list.runtime.scrollToKey({ key: "k9", animated: true }),
      ],
      [
        "к строке рядом",
        list => list.runtime.scrollToKey({ key: "k48", animated: true }),
      ],
      [
        "к далёкой строке мгновенно",
        list => list.runtime.scrollToKey({ key: "k9" }),
      ],
    ];

    // Событие о прыжке приходит то до замеров новых строк, то после них.
    it.each(
      LEAVES.flatMap(([name, go]) =>
        [4, 12, 20, 36].map(delay => [name, delay, go] as const),
      ),
    )(
      "из конца чата %s, событие через %i мс: прилипание не тянет обратно",
      (_, eventDelay, go) => {
        // Замеры строк на новом месте просыпались с прежним признаком «у конца» и
        // увозили ленту обратно вниз.
        const list = openAt(
          59,
          { maintainScrollAtEnd: true, maintainScrollAtEndAnimated: true },
          { eventDelay },
        );

        expect(list.store.peek("isWithinMaintainScrollAtEndThreshold")).toBe(
          true,
        );
        (list.adapter.scrollToEnd as jest.Mock).mockClear();
        go(list);
        list.run(24);

        expect(list.adapter.scrollToEnd).not.toHaveBeenCalled();
      },
    );

    it("цель, которая после замеров оказалась ближе порога, не телепортируется", () => {
      // Промежуточная точка пересчитывалась как «цель уже близко» и совпадала с
      // самой целью: переход мгновенно прыгал вместо плавного хода.
      const list = openAt(
        10,
        {},
        {
          real: index => (index > 19 ? 40 : 100),
        },
      );

      list.runtime.scrollToKey({ key: "k28", animated: true });
      list.run(16);

      const { calls } = (list.adapter.scrollToOffset as jest.Mock).mock;
      const [target, animated] = calls.at(-1) as [number, boolean];
      const [near] = calls.at(-2) as [number, boolean];

      expect([target, animated]).toEqual([
        list.runtime.getPositionByKey("k28"),
        true,
      ]);
      expect(target - near).toBeGreaterThan(SCROLL_LENGTH);
    });

    it("к мгновенному прыжку измерены и строки, вошедшие в экран после замеров", () => {
      // По оценке на экране пять строк, на деле они ниже, и снизу входит ещё одна.
      // Неизмеренная, она кадр стояла бы не на своём месте.
      const list = openAt(5, {}, { real: index => (index > 19 ? 90 : 100) });
      const move = (
        list.adapter.scrollToOffset as jest.Mock
      ).getMockImplementation()!;
      let unknown: string[] | undefined;

      (list.adapter.scrollToOffset as jest.Mock).mockImplementation(
        (to: number, animated: boolean) => {
          unknown ??= Array.from({ length: 6 }, (_, i) => `k${40 + i}`).filter(
            key => !list.runtime.isItemSizeKnown(key),
          );
          move(to, animated);
        },
      );
      list.runtime.scrollToKey({ key: "k40" });
      list.run(8);

      expect(unknown).toEqual([]);
    });

    it("запоздавшее событие со старого места не возвращает раскладку назад", () => {
      // Ленту до прыжка двигал отступ: последнее его событие приходит уже после,
      // и живое смещение UI-потока в этот момент ещё прежнее. Настоящее событие
      // следом выглядело бы броском на тысячи точек.
      const list = openAt(50, {}, { eventDelay: 40 });
      const before = list.runtime.getScroll();

      list.runtime.scrollToKey({ key: "k9" });
      for (let i = 0; i < 10 && list.runtime.getScroll() === before; i++) {
        nextFrame();
      }

      const landed = list.runtime.getScroll();

      expect(landed).toBeLessThan(before - 1000);
      (list.adapter.getOffset as jest.Mock).mockImplementation(() => before);
      // В сторону от цели: событие по ходу прыжка отсеяло бы и живое смещение.
      list.runtime.setScroll(before + 2);
      expect(list.runtime.getScroll()).toBe(landed);

      // Команда отступа, ушедшая до прыжка, доходит и после него: лента на кадр
      // возвращается уже за подтверждением прыжка.
      list.runtime.setScroll(landed);
      list.runtime.setScroll(before + 4);
      expect(list.runtime.getScroll()).toBe(landed);

      // Дальше верят любому событию.
      jest.advanceTimersByTime(200);
      list.runtime.setScroll(before);
      expect(list.runtime.getScroll()).toBe(before);
    });

    it("ход назад сразу после прыжка движется, а не отсеивается", () => {
      const list = openAt(14);
      const before = list.runtime.getScroll();

      list.runtime.scrollToKey({ key: "k9" });
      for (let i = 0; i < 10 && list.runtime.getScroll() === before; i++) {
        nextFrame();
      }
      list.runtime.setScroll(list.runtime.getScroll());
      list.runtime.scrollToKey({ key: "k14", animated: true });
      list.runtime.setScroll(before - 20);

      expect(list.runtime.getScroll()).toBe(before - 20);
    });

    it("ход начинается через два кадра после просьбы", () => {
      // Замер пути виден как задержка отклика на кнопку: лишних кадров в нём
      // быть не должно.
      const list = openAt(50);

      list.runtime.scrollToEnd(true);
      list.run(3);

      expect(list.adapter.scrollToEnd).toHaveBeenCalledTimes(1);
    });

    it("палец отменяет ход, который ещё не начался", () => {
      const list = openAt(45);

      list.runtime.scrollToEnd(true);
      list.runtime.onGestureBegin();
      list.run(16);

      expect(list.adapter.scrollToEnd).not.toHaveBeenCalled();
    });
  });

  it("стартовая позиция не теряет замер контента, пришедший посреди пересчёта", () => {
    const { runtime, adapter } = createRuntime(rows(40), {
      getFixedItemSize: undefined,
      initialScroll: { type: "key", key: "k20" },
    });

    // Первые замеры строк: пересчёт отложен до кадра.
    runtime.setItemSize("k0", 150);
    // Единственный замер контента приходит именно сейчас — нативный слой уже
    // догнал сумму строк, и другого замера не будет: высота больше не меняется.
    runtime.setContentSize(runtime.getContentSize());
    jest.advanceTimersByTime(16 * 4);

    // Без него доводка ждала бы до страховки и открыла список в начале.
    expect(adapter.scrollToOffset).toHaveBeenCalled();
  });
});

describe("ListRuntime — новые строки вдали от экрана", () => {
  beforeEach(() => {
    jest.useFakeTimers();
    globalThis.requestAnimationFrame = (callback: FrameRequestCallback) =>
      setTimeout(() => callback(0), 16) as unknown as number;
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  const measuredOnly = {
    getFixedItemSize: undefined,
    maintainVisibleContentPositionData: true,
    maintainVisibleContentPositionSize: true,
  };

  const openAt = (
    offset: number,
    overrides: Partial<IAnchorListRuntimeProps<IRow>> = {},
  ) => {
    const data = rows(1000);
    const props = { ...measuredOnly, ...overrides };
    const created = createRuntime(data, props);

    created.runtime.setScroll(offset);
    jest.advanceTimersByTime(200);

    const { start, end } = created.runtime.getRange();

    // Опорой удержания служит только измеренная строка. Высота равна оценке:
    // разойдись они, среднее сдвинуло бы экран на строки без замера.
    for (let index = start; index <= end; index++) {
      created.runtime.setItemSize(`k${index}`, ITEM_SIZE);
    }
    // Вместе со страховкой первого показа: до него позиция не держится.
    jest.advanceTimersByTime(2000);

    return {
      ...created,
      apply: (next: IRow[]) =>
        created.runtime.setProps({
          ...createProps(next, props),
          keyExtractor: KEY,
        }),
      data,
    };
  };
  const KEY = (item: IRow) => item.id;

  it("страница, дозагруженная далеко внизу, не монтируется ради замера", () => {
    const { store, apply, data } = openAt(50000, { keyExtractor: KEY });

    apply([...data, ...rows(20, "new")]);

    expect(boundKeys(store).filter(key => key.startsWith("new"))).toEqual([]);
  });

  it("история, пришедшая далеко сверху, не монтируется и не сдвигает экран", () => {
    const { store, runtime, apply, data } = openAt(50000, {
      keyExtractor: KEY,
    });
    const before = runtime.getRange().start;

    apply([...rows(20, "new"), ...data]);

    expect(boundKeys(store).filter(key => key.startsWith("new"))).toEqual([]);
    expect(runtime.getRange().start).toBe(before + 20);
  });

  it("страница, пришедшая вплотную к запасу, не монтируется целиком", () => {
    // Разом смонтированные ради замера три десятка строк — это два-три
    // пропущенных кадра посреди броска. Они выше экрана: запас дойдёт до них сам.
    const { store, runtime, apply, data } = openAt(300, {
      keyExtractor: KEY,
      drawDistance: 400,
    });

    runtime.onGestureBegin();
    apply([...rows(32, "new"), ...data]);

    expect(
      boundKeys(store).filter(key => key.startsWith("new")).length,
    ).toBeLessThan(10);
  });

  it("разделитель дня, уехавший вверх, не монтирует всю страницу", () => {
    // Верх куска — дата; с историей того же дня она встаёт выше неё. Правка
    // задевает экран одной строкой, а не тридцатью.
    const { store, runtime, apply, data } = openAt(0, {
      keyExtractor: KEY,
      drawDistance: 100,
      sticky: [{ edge: "start", indices: [0] }],
    });

    runtime.onGestureBegin();
    apply([data[0]!, ...rows(32, "new"), ...data.slice(1)]);

    const mounted = boundKeys(store).filter(key => key.startsWith("new"));

    // Вплотную к видимым — по замеру: оценка на кадр разошлась бы с высотой.
    expect(mounted).toContain("new31");
    expect(mounted.length).toBeLessThan(10);
  });

  it("без компенсации замеров строки сверху меряются сразу", () => {
    // Замерь их потом — контент уехал бы под пользователем: держать некому.
    const { store, apply, data } = openAt(50000, {
      keyExtractor: KEY,
      maintainVisibleContentPositionSize: false,
    });

    apply([...rows(20, "new"), ...data]);

    expect(boundKeys(store)).toContain("new0");
  });

  it("строка, вставленная на экране, ждёт замера", () => {
    const { store, runtime, apply, data } = openAt(50000, {
      keyExtractor: KEY,
    });
    const at = runtime.getRange().start + 2;

    apply([...data.slice(0, at), ...rows(1, "new"), ...data.slice(at)]);

    expect(boundKeys(store)).toContain("new0");
  });
});

describe("ListRuntime — запас на броске", () => {
  beforeEach(() => {
    jest.useFakeTimers();
    globalThis.requestAnimationFrame = (callback: FrameRequestCallback) =>
      setTimeout(() => callback(0), 16) as unknown as number;
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  /** Лента с тяжёлыми строками: каждая рендерится 10 мс. */
  const openHeavy = (props: Partial<IAnchorListRuntimeProps<IRow>> = {}) => {
    const created = createRuntime(rows(400), { drawDistance: 1000, ...props });
    const { store, runtime } = created;

    jest.advanceTimersByTime(2000);
    runtime.setScroll(3000);
    jest.advanceTimersByTime(60);
    runtime.onItemCommitted();
    jest.advanceTimersByTime(2000);

    const missing = () => {
      const { startBuffered, endBuffered } = runtime.getRange();
      const bound = new Set(boundKeys(store));

      return Array.from(
        { length: endBuffered - startBuffered + 1 },
        (_, i) => `k${startBuffered + i}`,
      ).filter(key => !bound.has(key));
    };

    return { ...created, missing };
  };

  it("видимое — сразу, запас — частями, и добирается он без нового события", () => {
    // Рендер идёт одним куском: с запасом разом первая строка попадала на экран
    // вместе с последней — несколько кадров пустоты в начале броска.
    const { missing, runtime, store } = openHeavy();

    runtime.setScroll(4000);

    const { start, end } = runtime.getRange();
    const bound = boundKeys(store);

    for (let i = start; i <= end; i++) expect(bound).toContain(`k${i}`);
    expect(missing().length).toBeGreaterThan(5);

    let previous = missing().length;

    for (let frame = 0; frame < 12 && previous > 0; frame++) {
      nextFrame();
      expect(missing().length).toBeLessThan(previous);
      previous = missing().length;
    }
    expect(missing()).toEqual([]);
  });

  it("прилипшая дата не ждёт своей очереди", () => {
    const { runtime, store } = openHeavy({
      sticky: [{ edge: "start", indices: [0, 31, 200] }],
    });

    runtime.setScroll(4000);

    expect(boundKeys(store)).toContain("k31");
  });

  it("строки прыжка не ждут: без них он показал бы пустоту", () => {
    const { runtime, store } = openHeavy();

    runtime.scrollToIndex({ index: 300 });

    expect(boundKeys(store)).toEqual(
      expect.arrayContaining(["k300", "k301", "k302", "k303", "k304"]),
    );
  });

  it("до первого показа предела нет: пустоты никто не видит", () => {
    const { runtime, store } = createRuntime(rows(400), {
      drawDistance: 1000,
      initialScroll: { type: "index", index: 100 },
      getFixedItemSize: undefined,
    });

    expect(store.peek("readyToRender")).not.toBe(true);
    runtime.onItemCommitted();
    runtime.setScroll(10000);

    const { startBuffered, endBuffered } = runtime.getRange();

    expect(boundKeys(store).length).toBeGreaterThanOrEqual(
      endBuffered - startBuffered + 1,
    );
  });
});

describe("ListRuntime — чат, растущий с двух сторон", () => {
  beforeEach(() => {
    jest.useFakeTimers();
    globalThis.requestAnimationFrame = (callback: FrameRequestCallback) =>
      setTimeout(() => callback(0), 16) as unknown as number;
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  const heightOf = (id: string) => 60 + ((Number(id.slice(1)) * 37) % 140);

  /**
   * Стенд с «нативным» слоем: скролл сдвигается компенсацией, смонтированные
   * строки меряются своей настоящей высотой — как это делают ячейки.
   */
  const createChat = (
    offset: number,
    drawDistance = 250,
    device: Partial<IAnchorListRuntimeProps<IRow>> = {},
  ) => {
    let from = 1000;
    let to = 1400;
    const message = (seq: number): IRow => ({ id: `m${seq}`, size: 0 });
    let data = Array.from({ length: to - from }, (_, i) => message(from + i));
    const native = { offset: 0, adjusted: 0 };
    const overrides = {
      getFixedItemSize: undefined,
      keyExtractor: (item: IRow) => item.id,
      drawDistance,
      gap: 8,
      maintainVisibleContentPositionData: true,
      maintainVisibleContentPositionSize: true,
      ...device,
    };
    const { store, runtime, adapter } = createRuntime(data, overrides);

    // Нативный слой применяет компенсацию сам — сдвигом смещения.
    store.listen("scrollAdjust", value => {
      const next = value ?? 0;

      native.offset += next - native.adjusted;
      native.adjusted = next;
    });
    (adapter.getOffset as jest.Mock).mockImplementation(() => native.offset);

    /**
     * Где строка нарисована: позиция контейнера, а не ответ ядра.
     *
     * Ядро вправе считать раскладку в своих координатах — глаз видит только то,
     * что ушло контейнерам и нативному слою.
     */
    const drawnTop = (key: string): number | undefined => {
      const count = store.peek("numContainers") ?? 0;

      for (let id = 0; id < count; id++) {
        if (store.peek(`containerItemKey${id}`) !== key) continue;

        const position = store.peek(`containerPosition${id}`)!;

        if (position === POSITION_OUT_OF_VIEW) continue;

        return (store.peek("contentOrigin") ?? 0) + position - native.offset;
      }

      return undefined;
    };

    const measure = () => {
      for (const key of boundKeys(store)) {
        const ratio = device.pixelRatio;
        const height = heightOf(key);

        // Нативный замер всегда кратен физическому пикселю.
        runtime.setItemSize(
          key,
          ratio ? Math.round(height * ratio) / ratio : height,
        );
      }
    };
    const settle = () => {
      for (let i = 0; i < 40; i++) {
        measure();
        nextFrame();
      }
    };
    const scrollTo = (next: number) => {
      native.offset = next;
      runtime.setScroll(next);
    };

    settle();
    scrollTo(offset);
    settle();
    // Доведённая позиция: у нативного слоя и списка она одна.
    scrollTo(native.offset);
    settle();

    return {
      runtime,
      settle,
      scrollTo,
      native,
      measure,
      /** Место видимых строк на экране — то, на что смотрит пользователь. */
      screen: () => {
        const { start, end } = runtime.getRange();

        return Array.from({ length: end - start + 1 }, (_, i) => {
          const key = runtime.getItemKeyAt(start + i)!;

          return {
            key,
            top: drawnTop(key)!,
          };
        });
      },
      grow: (above: number, below: number) => {
        from -= above;
        to += below;
        data = [
          ...Array.from({ length: above }, (_, i) => message(from + i)),
          ...data,
          ...Array.from({ length: below }, (_, i) => message(to - below + i)),
        ];
        runtime.setProps(createProps(data, overrides));
      },
      topOf: (key: string) => drawnTop(key)!,
      store,
    };
  };

  it.each([
    ["обе", true, true],
    ["только вставка", true, false],
    ["только размеры", false, true],
  ])("%s компенсации: под пальцем смещение не трогается", (_, data, size) => {
    // Сдвинутый посреди жеста `contentOffset` UIKit на своём такте ставит
    // обратно: лента на кадр прыгала на десятки точек.
    const chat = createChat(20000, 250, {
      maintainVisibleContentPositionData: data,
      maintainVisibleContentPositionSize: size,
    });
    const change = () => {
      if (data) {
        chat.grow(10, 0);
        chat.measure();
      } else {
        const above = chat.runtime.getItemKeyAt(
          chat.runtime.getRange().start - 1,
        )!;

        chat.runtime.setItemSize(above, 333);
      }
      nextFrame();
    };

    chat.runtime.onGestureBegin();
    chat.scrollTo(chat.native.offset + 40);

    const { adjusted } = chat.native;

    change();
    expect(chat.native.adjusted).toBe(adjusted);

    // Палец замер, событий нет — но он всё ещё на экране.
    jest.advanceTimersByTime(600);
    expect(chat.native.adjusted).toBe(adjusted);

    chat.runtime.onGestureEnd();
    jest.advanceTimersByTime(600);
    expect(chat.native.adjusted).not.toBe(adjusted);
  });

  it("в покое строки у экрана ждут замера, а не встают по оценке", () => {
    // Вставшая по оценке сдвигает ленту дважды: на неё и на поправку. В стоящей
    // ленте это видно дрожанием.
    const chat = createChat(300);
    const before = chat.store.peek("totalSize")!;

    chat.grow(3, 0);
    expect(chat.store.peek("totalSize")).toBe(before);
    chat.settle();
    expect(chat.store.peek("totalSize")).toBeGreaterThan(before + 180);
  });

  it("прилипшая дата под пальцем знает о сдвиге, принятом раскладкой", () => {
    // Её место и предел — в координатах слоя, а он отстаёт от ядра на
    // накопленное: без поправки дату выталкивало раньше следующей.
    const chat = createChat(20000, 250, {
      sticky: [
        {
          edge: "start",
          indices: Array.from({ length: 40 }, (_, i) => i * 10),
        },
      ],
    });
    const index = Math.ceil((chat.runtime.getRange().start + 1) / 10) * 10 + 10;

    chat.runtime.onGestureBegin();
    chat.scrollTo(chat.native.offset + 40);

    const before = chat.runtime.getStickyGeometry(index)!;
    const above = chat.runtime.getItemKeyAt(chat.runtime.getRange().start - 1)!;

    chat.runtime.setItemSize(above, 333);
    nextFrame();

    expect(chat.runtime.getStickyGeometry(index)).toEqual(before);
    expect(before.limit).toBeGreaterThan(before.position);
  });

  it("пустоты замеряются по тому, что нарисовано", () => {
    const chat = createChat(20000);
    const seen: IListCoverage[] = [];
    const wasEnabled = listPerf.enabled;

    listPerf.enabled = true;
    chat.runtime.screen.setListener({
      onCoverage: next => seen.push(next),
      onJump: jest.fn(),
      onPaint: jest.fn(),
      onTrack: jest.fn(),
    });

    try {
      // Включённому посреди жизни списка — сразу то, что уже нарисовано.
      jest.runAllTicks();
      expect(seen).toHaveLength(1);
      seen.length = 0;

      chat.scrollTo(chat.native.offset + 100);
      chat.scrollTo(chat.native.offset + 100);
      // Не сразу: строки попадают на экран коммитом React.
      expect(seen).toEqual([]);
      jest.runAllTicks();
      expect(seen).toHaveLength(1);

      const { segments, start, end } = seen[0]!;
      const { offset } = chat.native;
      const covering = () =>
        Array.from({ length: seen.at(-1)!.segments.length / 2 }, (_, i) =>
          seen.at(-1)!.segments.slice(i * 2, i * 2 + 2),
        );

      expect(segments).toEqual([...segments].sort((a, b) => a - b));
      // Зазоры между строками — не дыры: видимое закрыто одним отрезком.
      expect(
        covering().filter(
          ([from, to]) => from! <= offset && to! >= offset + SCROLL_LENGTH,
        ),
      ).toHaveLength(1);
      expect(start).toBe(0);
      expect(end).toBeGreaterThan(40000);

      // Ждущие замера нарисованы вне контента: дыру они не закрывают.
      const before = covering().length;

      chat.grow(5, 0);
      chat.runtime.calculateItemsInView();
      jest.runAllTicks();
      expect(covering().length).toBeLessThanOrEqual(before);

      chat.runtime.screen.setListener(undefined);
      seen.length = 0;
      chat.scrollTo(chat.native.offset + 100);
      jest.runAllTicks();
      expect(seen).toEqual([]);
    } finally {
      listPerf.enabled = wasEnabled;
    }
  });

  const cases: [string, number, number, number][] = [
    ["сверху в середине", 20000, 30, 0],
    ["сверху у самого верха", 300, 20, 0],
    ["большая страница сверху у верха", 300, 80, 0],
    ["снизу в середине", 20000, 0, 40],
    ["с двух сторон в середине", 20000, 30, 30],
    ["с двух сторон у верха", 300, 30, 30],
    ["с двух сторон у конца", 41000, 30, 30],
  ];

  it.each(cases)("%s: видимые строки не двигаются", (_, at, above, below) => {
    const chat = createChat(at);

    for (let page = 0; page < 5; page++) {
      const before = chat.screen();

      expect(before.length).toBeGreaterThan(0);

      chat.grow(above, below);
      // Сразу после правки и на каждом кадре, пока доезжают замеры.
      for (let frame = 0; frame < 12; frame++) {
        for (const { key, top } of before) {
          expect(Math.abs(chat.topOf(key) - top)).toBeLessThanOrEqual(1);
        }
        chat.measure();
        nextFrame();
      }
      chat.settle();
    }
  });

  it("на экране с дробной плотностью вставка не сдвигает ни на пиксель", () => {
    const ratio = 2.625;
    const chat = createChat(Math.round(20000 * ratio) / ratio, 250, {
      gap: 2,
      pixelRatio: ratio,
      shiftStep: 1 / ratio,
    });
    const pixels = (key: string) => Math.round(chat.topOf(key) * ratio);

    for (let page = 0; page < 5; page++) {
      const before = chat.screen().map(({ key }) => ({ key, at: pixels(key) }));

      chat.grow(23, 17);
      for (const { key, at } of before) expect(pixels(key)).toBe(at);
      chat.settle();
      for (const { key, at } of before) expect(pixels(key)).toBe(at);
    }
  });

  it("после вставки вдали прокрутка вверх к новым строкам идёт без прыжков", () => {
    // Дальние строки встали по среднему: их настоящая высота приходит на
    // подходе, и держать видимое обязана компенсация замеров.
    const chat = createChat(3000);

    chat.grow(30, 30);
    chat.settle();

    for (let step = 0; step < 150; step++) {
      const before = chat.screen();
      const moved = Math.min(40, chat.native.offset);

      chat.scrollTo(chat.native.offset - moved);
      chat.measure();
      nextFrame();
      nextFrame();

      for (const { key, top } of before.slice(0, 2)) {
        expect(Math.abs(chat.topOf(key) - top - moved)).toBeLessThanOrEqual(1);
      }
    }
  });

  it("пока лента едет, замеры сверху не трогают нативное смещение", () => {
    // Сдвиг посреди жеста спорит с самим жестом: UIKit на своём такте ставит
    // смещение по прежней модели, и лента на кадр прыгает туда и обратно.
    const chat = createChat(20000);
    const adjusted = chat.native.adjusted;

    chat.runtime.onGestureBegin();

    for (let step = 0; step < 60; step++) {
      const before = chat.screen();

      chat.scrollTo(chat.native.offset - 60);
      chat.measure();
      nextFrame();

      expect(chat.native.adjusted).toBe(adjusted);
      for (const { key, top } of before.slice(0, 3)) {
        const now = chat.topOf(key);

        if (now !== undefined) expect(Math.abs(now - top - 60)).toBeLessThan(1);
      }
    }

    const before = chat.screen();

    chat.runtime.onGestureEnd();
    chat.settle();

    // Остановились — накопленное ушло одним сдвигом, экран его не заметил.
    expect(chat.native.adjusted).not.toBe(adjusted);
    for (const { key, top } of before) {
      expect(Math.abs(chat.topOf(key) - top)).toBeLessThanOrEqual(1);
    }
    expect(chat.runtime.getScroll()).toBeCloseTo(chat.native.offset);
  });

  it("событие скролла между замером и кадром не сдвигает строки на глазах", () => {
    // Замер меняет раскладку сразу, а компенсация ждёт конца кадра. Проход по
    // событию, вклинившийся между ними, публиковал новые позиции без неё — на
    // кадр вся лента прыгала на разницу оценки и замера.
    const chat = createChat(20000);

    chat.runtime.onGestureBegin();
    for (let step = 0; step < 60; step++) {
      const before = chat.screen();

      chat.measure();
      chat.scrollTo(chat.native.offset - 60);

      for (const { key, top } of before.slice(0, 3)) {
        const now = chat.topOf(key);

        if (now !== undefined) expect(Math.abs(now - top - 60)).toBeLessThan(1);
      }
      nextFrame();
    }
  });

  /** Бросок к началу ровным ходом; время событий — по кадрам. */
  const flingUp = (chat: ReturnType<typeof createChat>, frames: number) => {
    for (let i = 0; i < frames; i++) {
      chat.scrollTo(chat.native.offset - 40);
      chat.measure();
      nextFrame();
    }
  };

  it("свой сдвиг у начала ленты не принимается за движение пальца", () => {
    // Событие после подгрузки несёт и сдвиг: тысячи точек вниз за кадр. По
    // такой «скорости» запас рисовался бы вниз, а лента едет вверх — в пустоту.
    const chat = createChat(900);

    chat.runtime.onGestureBegin();
    flingUp(chat, 14);

    const before = chat.runtime.getVelocity();

    expect(before).toBeLessThan(-1);
    chat.grow(40, 0);

    // На каждом кадре, а не в конце: всплеск живёт одно событие, но запас
    // успевает уехать не туда.
    for (let frame = 0; frame < 4; frame++) {
      flingUp(chat, 1);
      expect(chat.runtime.getVelocity()).toBeLessThan(before / 2);
      expect(chat.runtime.getVelocity()).toBeGreaterThan(before * 2);
    }
    expect(chat.native.adjusted).not.toBe(0);
  });

  it("событие, отправленное до сдвига, не уводит раскладку на его величину", () => {
    const chat = createChat(900);

    chat.runtime.onGestureBegin();
    // До самого начала: копить сдвиг здесь уже нельзя, и он уходит сразу.
    flingUp(chat, 17);

    const unshifted = chat.native.offset;

    chat.grow(40, 0);
    // Нативный слой ещё ехал по-старому, когда список уже сдвинул раскладку.
    chat.runtime.setScroll(unshifted - 40);

    expect(
      Math.abs(chat.runtime.getScroll() - chat.native.offset),
    ).toBeLessThan(100);
  });

  it("страница истории под пальцем вдали от начала не двигает смещение", () => {
    const chat = createChat(20000);
    const { offset } = chat.native;

    chat.runtime.onGestureBegin();
    chat.scrollTo(offset - 30);

    const before = chat.screen();

    chat.grow(40, 40);

    expect(chat.native.offset).toBe(offset - 30);
    for (const { key, top } of before) {
      expect(Math.abs(chat.topOf(key) - top)).toBeLessThanOrEqual(1);
    }
  });

  it("у самого верха лента доезжает до первой строки, а не до пустоты", () => {
    const chat = createChat(6000);

    chat.runtime.onGestureBegin();
    for (let step = 0; step < 400 && chat.native.offset > 0; step++) {
      chat.scrollTo(Math.max(0, chat.native.offset - 60));
      chat.measure();
      nextFrame();
    }
    chat.runtime.onGestureEnd();
    chat.settle();

    expect(chat.native.offset).toBe(0);
    expect(chat.topOf("m1000")).toBeCloseTo(0);
  });

  it("после остановки накопленного не остаётся: высота слоя честная", () => {
    const chat = createChat(20000);

    chat.runtime.onGestureBegin();
    for (let step = 0; step < 40; step++) {
      chat.scrollTo(chat.native.offset - 60);
      chat.measure();
      nextFrame();
    }
    chat.runtime.onGestureEnd();
    chat.settle();

    const last = chat.runtime.getPositionByKey("m1399")!;

    expect(chat.store.peek("totalSize")).toBeCloseTo(
      last + chat.runtime.getSizeAtIndex(399)!,
    );
  });
});

describe("ListRuntime — вставка сразу после открытия", () => {
  /*
   * Жалоба: лента карточек открылась, слева появился спиннер — и встал на экран,
   * а когда пришла страница, карточки уехали на его ширину.
   *
   * Первая отрисовка и сдвиг ушли в нативный слой одной транзакцией. Узел, по
   * которому он узнаёт о сдвиге, сразу встал на сдвинутое место, и сдвигаться с
   * его точки зрения было нечему.
   */
  beforeEach(() => {
    jest.useFakeTimers();
    globalThis.requestAnimationFrame = (callback: FrameRequestCallback) =>
      setTimeout(() => callback(0), 16) as unknown as number;
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  const SPINNER: IRow = { id: "spinner", size: 120 };

  const open = () => {
    const data = rows(40);
    const overrides = {
      maintainVisibleContentPositionData: true,
      maintainVisibleContentPositionSize: true,
    };
    const list = createRuntime(data, overrides);
    const topOf = (key: string) => {
      const count = list.store.peek("numContainers") ?? 0;

      for (let id = 0; id < count; id++) {
        if (list.store.peek(`containerItemKey${id}`) === key) {
          return list.store.peek(`containerPosition${id}`)!;
        }
      }

      return undefined;
    };

    return {
      ...list,
      insertSpinner: () =>
        list.runtime.setProps(createProps([SPINNER, ...data], overrides)),
      topOf,
    };
  };

  it("пока узел не смонтирован, сдвиг держит раскладка, а не скролл", () => {
    const { insertSpinner, runtime, store, topOf } = open();

    runtime.onAnchorCommitted();
    insertSpinner();
    jest.advanceTimersByTime(400);

    expect(store.peek("scrollAdjust") ?? 0).toBe(0);
    // Смещение прежнее — ноль, и строка стоит, где стояла.
    expect(topOf("k0")).toBe(0);
  });

  it("смонтирован — нативный слой получает сдвиг, и строка остаётся на месте", () => {
    const { insertSpinner, runtime, store, topOf } = open();

    runtime.onAnchorCommitted();
    insertSpinner();
    jest.advanceTimersByTime(16);
    runtime.onAnchorMounted();

    expect(store.peek("scrollAdjust")).toBe(120);
    expect(topOf("k0")).toBe(120);
  });

  it("после монтирования сдвиг уходит сразу", () => {
    const { insertSpinner, runtime, store } = open();

    runtime.onAnchorCommitted();
    runtime.onAnchorMounted();
    insertSpinner();

    expect(store.peek("scrollAdjust")).toBe(120);
  });

  it("без удержания держать нечего", () => {
    const { runtime, store } = createRuntime(rows(40));

    runtime.onAnchorCommitted();
    runtime.setProps(createProps([SPINNER, ...rows(40)]));
    runtime.onAnchorMounted();

    expect(store.peek("scrollAdjust") ?? 0).toBe(0);
  });
});

describe("ListRuntime — живые сообщения у конца", () => {
  beforeEach(() => {
    jest.useFakeTimers();
    globalThis.requestAnimationFrame = (callback: FrameRequestCallback) =>
      setTimeout(() => callback(0), 16) as unknown as number;
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  const ROW = 84;
  const ANIMATION_FRAMES = 18;

  /**
   * Чат, открытый у конца, с нативным слоем поверх ядра.
   *
   * Нативный слой узнаёт о раскладке кадром позже, шлёт свой размер контента и
   * едет к тому концу, который у него сейчас, — ровно на этих расхождениях
   * прилипание и терялось.
   */
  const createLiveChat = () => {
    let data = rows(40, "m", 0);
    const overrides = {
      getFixedItemSize: undefined,
      keyExtractor: (item: IRow) => item.id,
      initialScroll: { type: "end" } as const,
      maintainScrollAtEnd: true,
      maintainScrollAtEndAnimated: true,
      maintainVisibleContentPositionData: true,
      maintainVisibleContentPositionSize: true,
      drawDistance: 250,
    };
    const { store, runtime, adapter } = createRuntime(data, overrides);
    const native = {
      offset: 0,
      height: 0,
      /** Размер, о котором список уже знает. */
      reported: 0,
      target: undefined as number | undefined,
    };
    const max = () => Math.max(0, native.height - SCROLL_LENGTH);
    const targets: number[] = [];

    (adapter.getOffset as jest.Mock).mockImplementation(() => native.offset);
    (adapter.scrollToOffset as jest.Mock).mockImplementation((to: number) => {
      native.offset = Math.min(to, max());
      runtime.setScroll(native.offset);
    });
    (adapter.scrollToEnd as jest.Mock).mockImplementation(
      (animated: boolean) => {
        // Команда идёт следом за коммитом: строки к ней уже смонтированы.
        native.height = store.peek("totalSize") ?? 0;
        targets.push(max());
        native.target = max();
        if (!animated) native.offset = max();
      },
    );

    // Компенсацию нативный слой применяет сам, в одном кадре с раскладкой.
    let adjusted = store.peek("scrollAdjust") ?? 0;

    store.listen("scrollAdjust", value => {
      native.height = store.peek("totalSize") ?? 0;
      native.offset += (value ?? 0) - adjusted;
      adjusted = value ?? 0;
    });

    const sizes = new Map<string, number>();
    const frame = () => {
      // Замер новых строк приходит сразу после их коммита.
      for (const key of boundKeys(store))
        runtime.setItemSize(key, sizes.get(key) ?? ROW);

      const height = store.peek("totalSize") ?? 0;

      if (height !== native.reported) {
        native.height = height;
        native.reported = height;
        runtime.setContentSize(height);
      }
      if (native.target !== undefined && native.offset !== native.target) {
        const left = native.target - native.offset;

        native.offset =
          Math.abs(left) < 2
            ? native.target
            : native.offset + left / (ANIMATION_FRAMES / 3);
        runtime.setScroll(native.offset);
      }
      nextFrame();
    };
    const wait = (count: number) => {
      for (let i = 0; i < count; i++) frame();
    };

    wait(120);
    native.offset = max();
    runtime.setScroll(native.offset);
    wait(20);
    targets.length = 0;

    return {
      runtime,
      native,
      targets,
      wait,
      left: () => runtime.getContentSize() - SCROLL_LENGTH - native.offset,
      /** Правка сообщения: новый объект в данных и новая высота замером. */
      edit: (key: string, size: number) => {
        sizes.set(key, size);
        data = data.map(row => (row.id === key ? { ...row } : row));
        runtime.setProps(createProps(data, overrides));
      },
      /** Верх строки на экране. */
      topOf: (key: string) => runtime.getPositionByKey(key)! - native.offset,
      receive: (count = 1) => {
        data = [...data, ...rows(count, `new${data.length}-`, 0)];
        runtime.setProps(createProps(data, overrides));
      },
    };
  };

  it("новое сообщение показывается целиком и одним движением", () => {
    const chat = createLiveChat();

    expect(chat.left()).toBeCloseTo(0);
    chat.receive();
    chat.wait(60);

    expect(chat.left()).toBeCloseTo(0);
    // Доезд по недомеренному контенту — это два движения вместо одного: лента
    // дёргается, а потом едет.
    expect(chat.targets).toEqual([chat.native.offset]);
  });

  it("правка сообщения у конца раздвигает ленту вверх, а не толкает низ", () => {
    // Держи список верх — всё под правкой прыгнуло бы вниз и анимированно
    // вернулось: у конца пользователь смотрит на последние сообщения.
    const chat = createLiveChat();
    const before = chat.topOf("m39");

    chat.edit("m37", ROW + 140);
    for (let i = 0; i < 30; i++) {
      chat.wait(1);
      expect(Math.abs(chat.topOf("m39") - before)).toBeLessThanOrEqual(1);
    }

    expect(chat.left()).toBeCloseTo(0);
  });

  it("пачка выше экрана не теряет конец", () => {
    const chat = createLiveChat();

    chat.receive(12);
    chat.wait(90);

    expect(chat.left()).toBeCloseTo(0);
  });

  it("сообщения чаще, чем длится доезд, ленту от конца не отрывают", () => {
    const chat = createLiveChat();

    for (let i = 0; i < 20; i++) {
      chat.receive();
      chat.wait(6);
      // Отставание — пара последних строк, а не вся серия.
      expect(chat.left()).toBeLessThan(ROW * 4);
    }
    chat.wait(60);

    expect(chat.left()).toBeCloseTo(0);
  });

  it("палец, уводящий ленту от конца, не перебивается замером сверху", () => {
    // Первые точки жеста — ещё «у конца», и замер строки над экраном в этот
    // момент запускал доезд: лента рвалась из-под пальца вниз.
    const chat = createLiveChat();

    chat.runtime.onGestureBegin();
    chat.runtime.setScroll((chat.native.offset -= 20));
    chat.runtime.setItemSize("m30", ROW + 40);
    chat.wait(10);

    expect(chat.targets).toEqual([]);
  });

  it("инерция прочь от конца не перебивается сообщением", () => {
    const chat = createLiveChat();

    chat.runtime.onGestureBegin();
    chat.runtime.setScroll((chat.native.offset -= 20));
    chat.runtime.onGestureEnd();
    chat.runtime.setScroll((chat.native.offset -= 10));
    chat.receive();
    chat.wait(4);

    expect(chat.targets).toEqual([]);
  });

  it("клавиатура, закрывшаяся вместе с отправкой, доезд не отменяет", () => {
    // Отступ схлопнулся и повёз ленту вниз, пока доезд ждал кадра. Список
    // принимал это за палец, и новое сообщение оставалось под панелью.
    const chat = createLiveChat();

    chat.receive();
    chat.runtime.setScroll((chat.native.offset -= 20));
    chat.wait(60);

    expect(chat.left()).toBeCloseTo(0);
  });

  it("переход из конца чата обратно вниз не возвращается", () => {
    // Замеры новых строк приходят раньше события о прыжке. Прилипание спрашивало
    // про прежнее место — «у конца» — и увозило ленту назад.
    const chat = createLiveChat();

    chat.runtime.scrollToKey({ key: "m5" });
    chat.wait(3);
    chat.receive();
    chat.wait(60);

    expect(chat.targets).toEqual([]);
    expect(Math.abs(chat.topOf("m5"))).toBeLessThanOrEqual(1);
  });

  it("команда ушла, лента ещё не тронулась: замер её не перебивает", () => {
    const { adapter, runtime, store } = createRuntime(rows(60), {
      drawDistance: 2000,
      getFixedItemSize: undefined,
      maintainScrollAtEnd: true,
    });
    const measure = () =>
      boundKeys(store).forEach(key => runtime.setItemSize(key, ITEM_SIZE));

    (adapter.getOffset as jest.Mock).mockReturnValue(5500);
    runtime.setScroll(5500);
    for (let i = 0; i < 20; i++) {
      measure();
      nextFrame();
    }
    rest();
    (adapter.scrollToEnd as jest.Mock).mockClear();

    runtime.scrollToKey({ key: "k50", animated: true });
    for (let i = 0; i < 10; i++) {
      if ((adapter.scrollToOffset as jest.Mock).mock.calls.length > 0) break;
      measure();
      nextFrame();
    }
    expect(adapter.scrollToOffset).toHaveBeenCalledWith(5000, true);
    runtime.setItemSize("k59", 160);
    for (let i = 0; i < 4; i++) nextFrame();

    expect(adapter.scrollToEnd).not.toHaveBeenCalled();
  });

  it("анимированный переход из конца прилипанием не отменяется", () => {
    const chat = createLiveChat();

    chat.runtime.scrollToKey({ key: "m30", animated: true });
    chat.receive();
    chat.wait(2);
    chat.edit("m38", ROW + 60);
    chat.wait(4);

    expect(chat.targets).toEqual([]);
  });

  it.each([
    ["объявлена заранее", { getFixedItemSize: () => ROW }],
    ["меряется", {}],
  ])("доезжает и до сообщения, чья высота %s", (_, props) => {
    const { adapter, runtime, store } = createRuntime(rows(40, "k", ROW), {
      maintainScrollAtEnd: true,
      ...props,
    });

    (adapter.getOffset as jest.Mock).mockReturnValue(40 * ROW - SCROLL_LENGTH);
    runtime.setScroll(40 * ROW - SCROLL_LENGTH);
    rest();
    expect(store.peek("isWithinMaintainScrollAtEndThreshold")).toBe(true);
    runtime.setProps(
      createProps(rows(41, "k", ROW), { maintainScrollAtEnd: true, ...props }),
    );
    for (let i = 0; i < 4; i++) nextFrame();

    expect(adapter.scrollToEnd).toHaveBeenCalledTimes(1);
  });

  it("замер контента обогнал раскладку: «был у конца» помнится", () => {
    // Выросшее сообщение сперва увеличивает контент — и расстояние до конца.
    // Прочитанный после этого, флаг отвечал бы уже «не у конца».
    const props = { getFixedItemSize: undefined, maintainScrollAtEnd: true };
    const { adapter, runtime, store } = createRuntime(rows(40), props);
    const offset = 40 * ITEM_SIZE - SCROLL_LENGTH;

    boundKeys(store).forEach(key => runtime.setItemSize(key, ITEM_SIZE));
    (adapter.getOffset as jest.Mock).mockReturnValue(offset);
    runtime.setScroll(offset);
    rest();
    boundKeys(store).forEach(key => runtime.setItemSize(key, ITEM_SIZE));
    rest();
    (adapter.scrollToEnd as jest.Mock).mockClear();

    runtime.setItemSize("k39", 400);
    runtime.setContentSize(4300);
    runtime.setScroll(offset);
    for (let i = 0; i < 4; i++) nextFrame();
    expect(adapter.scrollToEnd).toHaveBeenCalledTimes(1);

    // И забывается: ушедшего от конца следующий замер назад не везёт.
    rest();
    runtime.onGestureBegin();
    (adapter.getOffset as jest.Mock).mockReturnValue(1000);
    runtime.setScroll(1000);
    runtime.onGestureEnd();
    rest();
    (adapter.scrollToEnd as jest.Mock).mockClear();
    runtime.setItemSize("k39", 600);
    for (let i = 0; i < 4; i++) nextFrame();
    expect(adapter.scrollToEnd).not.toHaveBeenCalled();
  });

  it("опоздавший замер прошлой раскладки не съедает место под сообщением", () => {
    // Лента не доезжала до конца ровно на высоту последнего сообщения.
    const { runtime } = createRuntime(rows(40));

    // Подвал выше сообщения: прежний замер ещё похож на верный.
    runtime.setContentSize(4160);
    runtime.setProps(createProps(rows(41)));
    runtime.setContentSize(4160);

    expect(runtime.getContentSize()).toBe(4260);
  });

  it("размонтированный список ничего не доделывает", () => {
    const chat = createLiveChat();
    const { adapter, runtime, store } = createRuntime(rows(400));

    jest.advanceTimersByTime(2000);
    runtime.setProps(createProps(rows(400, "other")));
    runtime.scrollToKey({ key: "other200" });
    runtime.dispose();
    jest.advanceTimersByTime(2000);

    expect(adapter.scrollToOffset).not.toHaveBeenCalled();
    expect(store.peek("numContainers")).toBeGreaterThan(0);

    chat.runtime.onGestureBegin();
    chat.runtime.setScroll((chat.native.offset -= 600));
    chat.runtime.setItemSize("m20", ROW + 90);

    const { offset } = chat.native;

    chat.runtime.dispose();
    jest.advanceTimersByTime(2000);
    expect(chat.native.offset).toBe(offset);
  });

  it("палец посреди доезда останавливает его насовсем", () => {
    const chat = createLiveChat();

    chat.receive(12);
    chat.wait(6);
    chat.runtime.onGestureBegin();
    chat.native.target = undefined;
    chat.runtime.setScroll((chat.native.offset -= 300));
    chat.runtime.onGestureEnd();

    const held = chat.native.offset;

    chat.receive();
    chat.wait(60);

    expect(chat.native.offset).toBe(held);
  });
});

describe("ListRuntime — мгновенный переход", () => {
  beforeEach(() => {
    jest.useFakeTimers();
    globalThis.requestAnimationFrame = (callback: FrameRequestCallback) =>
      setTimeout(() => callback(0), 16) as unknown as number;
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  const measuredProps = {
    getFixedItemSize: undefined,
    maintainVisibleContentPositionData: true,
    maintainVisibleContentPositionSize: true,
  };

  it("замеры между командой и событием скролла цель не уводят", () => {
    // Команда ушла, событие ещё в пути, а строки новой точки уже меряются.
    // Опора, снятая по старому месту, сдвигала бы новое на чужую величину.
    const { runtime, adapter } = createRuntime(rows(1000), measuredProps);
    let native = 0;

    (adapter.getOffset as jest.Mock).mockImplementation(() => native);
    (adapter.scrollToOffset as jest.Mock).mockImplementation((to: number) => {
      native = to;
    });
    for (let i = 0; i < 8; i++) runtime.setItemSize(`k${i}`, ITEM_SIZE);
    jest.advanceTimersByTime(2000);

    runtime.scrollToKey({ key: "k500", viewPosition: 0 });
    for (let frame = 0; frame < 10 && native === 0; frame++) nextFrame();
    expect(native).toBeGreaterThan(0);

    // Строки у прежнего места уточнились ровно в этот промежуток.
    runtime.setItemSize("k3", ITEM_SIZE + 90);
    runtime.setScroll(native);
    rest();

    const top = runtime.getPositionByKey("k500")! - runtime.getScroll();

    expect(Math.abs(top)).toBeLessThanOrEqual(1);
  });

  it("прежний экран цел, пока скролл не доехал", () => {
    // Команда и новая раскладка доходят до экрана в разных кадрах: забери
    // контейнеры у видимых строк сразу — в кадре между ними на экране дыры.
    const { store, runtime, adapter } = createRuntime(rows(1000));

    jest.advanceTimersByTime(2000);
    runtime.scrollToKey({ key: "k500", viewPosition: 0 });
    for (let frame = 0; frame < 6; frame++) nextFrame();

    expect(adapter.scrollToOffset).toHaveBeenCalled();
    expect(boundKeys(store)).toEqual(
      expect.arrayContaining(["k0", "k1", "k2", "k3", "k4", "k500", "k504"]),
    );

    runtime.setScroll(50000);
    rest();

    expect(boundKeys(store)).not.toContain("k0");
  });

  describe("после подмены данных целиком", () => {
    const open = () => {
      const created = createRuntime(rows(400));

      jest.advanceTimersByTime(2000);

      return created;
    };

    it("чужие строки до прыжка не показываются", () => {
      // От прежнего экрана ничего не осталось, а новая цель ещё не измерена:
      // на прежнем смещении лежат случайные строки, и показать их — вспышка.
      const { store, runtime, adapter } = open();

      runtime.setProps(createProps(rows(400, "other")));
      runtime.scrollToKey({ key: "other200" });
      expect(store.peek("concealed")).toBe(true);

      for (let frame = 0; frame < 6; frame++) nextFrame();
      runtime.setScroll(20000);
      for (let frame = 0; frame < 4; frame++) nextFrame();

      expect(adapter.scrollToOffset).toHaveBeenCalledTimes(1);
      expect(store.peek("concealed")).toBe(false);
    });

    it("переход в конец — тоже без вспышки", () => {
      const { store, runtime } = open();

      runtime.setProps(createProps(rows(400, "other")));
      runtime.scrollToEnd();
      expect(store.peek("concealed")).toBe(true);

      for (let frame = 0; frame < 6; frame++) nextFrame();
      runtime.setScroll(39500);
      for (let frame = 0; frame < 4; frame++) nextFrame();

      expect(store.peek("concealed")).toBe(false);
    });

    it("цель уже в запасе — прячется и тогда: рядом с ней чужие строки", () => {
      const { store, runtime } = open();

      runtime.setProps(createProps(rows(400, "other")));
      runtime.scrollToKey({ key: "other0" });

      expect(store.peek("concealed")).toBe(true);
    });

    it("пока идут замеры цели, остаётся скрытым — но не вечно", () => {
      // Показанное раньше тут же переложилось бы на глазах.
      const { store, runtime } = createRuntime(rows(400), {
        getFixedItemSize: undefined,
      });
      const measure = (size: number) =>
        boundKeys(store).forEach(key => runtime.setItemSize(key, size));

      measure(100);
      jest.advanceTimersByTime(2000);
      runtime.setProps(
        createProps(rows(400, "other"), { getFixedItemSize: undefined }),
      );
      runtime.scrollToKey({ key: "other200" });
      for (let frame = 0; frame < 2; frame++) nextFrame();
      while (store.peek("concealed") && runtime.getRange().start < 100) {
        measure(100);
        nextFrame();
      }
      for (let frame = 0; frame < 4; frame++) {
        measure(110 + frame * 10);
        nextFrame();
      }
      expect(store.peek("concealed")).toBe(true);

      for (let frame = 0; frame < 12; frame++) {
        measure(200 + frame * 10);
        nextFrame();
      }
      expect(store.peek("concealed")).toBe(false);
    });

    it("показывает и тогда, когда переход отменён жестом", () => {
      const { store, runtime } = open();

      runtime.setProps(createProps(rows(400, "other")));
      runtime.scrollToKey({ key: "other200" });
      runtime.onGestureBegin();

      expect(store.peek("concealed")).toBe(false);
    });

    it("не прячет, когда на экране хоть что-то осталось", () => {
      const { store, runtime } = open();

      runtime.setProps(createProps([...rows(3), ...rows(400, "other")]));
      runtime.scrollToKey({ key: "other200" });

      expect(store.peek("concealed")).toBeFalsy();
    });

    it("не прячет, если переход попросили позже подмены", () => {
      const { store, runtime } = open();

      runtime.setProps(createProps(rows(400, "other")));
      jest.advanceTimersByTime(200);
      runtime.scrollToKey({ key: "other200" });

      expect(store.peek("concealed")).toBeFalsy();
    });
  });
});

describe("ListRuntime — серия вставок над экраном", () => {
  beforeEach(() => {
    jest.useFakeTimers();
    globalThis.requestAnimationFrame = (callback: FrameRequestCallback) =>
      setTimeout(() => callback(0), 16) as unknown as number;
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  const HEIGHTS = [56, 84, 120, 68, 160, 92];
  const heightOf = (id: string) => HEIGHTS[Number(id.slice(1)) % 6]!;

  interface IDevice {
    ratio: number;
    shiftStep?: number;
  }

  /**
   * Стенд «Компенсация позиции»: список стоит, строки вставляются кнопкой.
   *
   * Нативный слой здесь полный: применил сдвиг — прислал событие скролла,
   * кадром позже, со смещением на сетке экрана.
   */
  const createStand = (
    { ratio, shiftStep }: IDevice,
    eventDelay: number,
    options: {
      offset?: number;
      props?: Partial<IAnchorListRuntimeProps<IRow>>;
    } = {},
  ) => {
    let next = 10000;
    let data: IRow[] = Array.from({ length: 60 }, (_, i) => ({
      id: `m${i}`,
      size: 0,
    }));
    const overrides = {
      getFixedItemSize: undefined,
      keyExtractor: (item: IRow) => item.id,
      estimatedItemSize: 92,
      drawDistance: 400,
      gap: 8,
      maintainVisibleContentPositionData: true,
      maintainVisibleContentPositionSize: true,
      pixelRatio: ratio,
      shiftStep,
      ...options.props,
    };
    const { store, runtime, adapter } = createRuntime(data, overrides);
    const native = { offset: 0, adjusted: 0 };
    const grid = (value: number) => Math.round(value * ratio) / ratio;
    const events: { at: number; offset: number }[] = [];
    let frame = 0;

    (adapter.getOffset as jest.Mock).mockImplementation(() => native.offset);
    store.listen("scrollAdjust", value => {
      native.offset = grid(native.offset + (value ?? 0) - native.adjusted);
      native.adjusted = value ?? 0;
      events.push({ at: frame + eventDelay, offset: native.offset });
    });

    const resized = new Map<string, number>();
    const measure = () => {
      for (const key of boundKeys(store)) {
        runtime.setItemSize(key, grid(resized.get(key) ?? heightOf(key)));
      }
    };
    const step = () => {
      frame++;
      while (events.length > 0 && events[0]!.at <= frame) {
        runtime.setScroll(events.shift()!.offset);
      }
      measure();
      nextFrame();
    };
    const run = (frames: number) => {
      for (let i = 0; i < frames; i++) step();
    };

    run(60);
    native.offset = options.offset ?? 2000;
    runtime.setScroll(native.offset);
    run(60);

    /** Место строки на экране — по контейнеру, как его видит глаз. */
    const topOf = (key: string) => {
      for (let id = 0; id < (store.peek("numContainers") ?? 0); id++) {
        if (store.peek(`containerItemKey${id}`) === key) {
          return store.peek(`containerPosition${id}`)! - native.offset;
        }
      }

      return NaN;
    };

    return {
      run,
      topOf,
      native,
      /** Палец везёт ленту: `delta` точек за кадр. */
      fling: (delta: number, frames: number) => {
        for (let i = 0; i < frames; i++) {
          native.offset += delta;
          runtime.setScroll(native.offset);
          measure();
          nextFrame();
        }
      },
      firstWhole: () => {
        const { start, end } = runtime.getRange();

        for (let i = start; i <= end; i++) {
          const key = runtime.getItemKeyAt(i)!;

          if (topOf(key) >= 0) return key;
        }

        return "";
      },
      resizeAbove: (size: number) => {
        resized.set(runtime.getItemKeyAt(runtime.getRange().start - 1)!, size);
      },
      insertAbove: () => {
        const at = runtime.getRange().start;
        const added = Array.from({ length: 5 }, () => ({
          id: `m${next++}`,
          size: 0,
        }));

        data = [...data.slice(0, at), ...added, ...data.slice(at)];
        runtime.setProps(createProps(data, overrides));
        measure();
      },
    };
  };

  const devices: [string, IDevice][] = [
    ["iOS", { ratio: 3 }],
    ["Android", { ratio: 2.625, shiftStep: 1 / 2.625 }],
  ];
  const cases = devices.flatMap(([name, device]) =>
    [1, 2, 4].flatMap(delay =>
      [1, 3, 8, 20, 40].map(pause => [name, delay, pause, device] as const),
    ),
  );

  it.each(cases)(
    "%s, событие через %i кадр., нажатия через %i: строка стоит",
    (_, delay, pause, device) => {
      const stand = createStand(device, delay);
      const key = stand.firstWhole();
      const before = stand.topOf(key);
      const drift: number[] = [];

      for (let tap = 0; tap < 25; tap++) {
        stand.insertAbove();
        stand.run(pause);
        drift.push(Math.round((stand.topOf(key) - before) * 100) / 100);
      }
      stand.run(60);
      drift.push(Math.round((stand.topOf(key) - before) * 100) / 100);

      // Ровно, а не «в пределах пикселя»: в стоящей ленте и пиксель виден
      // дрожанием.
      expect(drift.filter(value => !(Math.abs(value) < 0.05))).toEqual([]);
    },
  );

  it("сдвигает один раз и точно, а не по оценке с поправкой", () => {
    // Оценка с поправкой — это два сдвига подряд. На броске второй незаметен, в
    // стоящей ленте оба видны дрожанием.
    const stand = createStand({ ratio: 3 }, 1);
    const seen: number[] = [];

    for (let tap = 0; tap < 4; tap++) {
      const before = stand.native.adjusted;

      stand.insertAbove();
      for (let frame = 0; frame < 12; frame++) {
        stand.run(1);
        seen.push(stand.native.adjusted);
      }

      const steps = new Set(seen.filter(value => value !== before));

      // Зазоры новых строк известны сразу, высоты — замером: больше двух
      // разных положений не бывает.
      expect(steps.size).toBeLessThanOrEqual(2);
      expect(Math.max(...seen)).toBe(stand.native.adjusted);
      seen.length = 0;
    }
  });

  describe("включена только компенсация вставки", () => {
    const props = { maintainVisibleContentPositionSize: false };

    it.each(cases)(
      "%s, событие через %i кадр., нажатия через %i: строка стоит",
      (_, delay, pause, device) => {
        // Рост новой строки с нуля до её высоты — часть вставки. Сочти его
        // изменением размера — и лента уедет на всю высоту вставленного.
        const stand = createStand(device, delay, { props });
        const key = stand.firstWhole();
        const before = stand.topOf(key);
        const drift: number[] = [];

        for (let tap = 0; tap < 10; tap++) {
          stand.insertAbove();
          stand.run(pause);
          drift.push(Math.round((stand.topOf(key) - before) * 100) / 100);
        }

        expect(drift.filter(value => !(Math.abs(value) < 0.05))).toEqual([]);
      },
    );

    it("в самом верху прежняя строка тоже остаётся на месте", () => {
      const stand = createStand({ ratio: 3 }, 1, { offset: 0, props });

      for (let tap = 0; tap < 4; tap++) {
        stand.insertAbove();
        stand.run(20);
        expect(stand.topOf("m0")).toBeCloseTo(0, 1);
      }
    });

    it.each([120, 450])(
      "вставка посреди броска в %i точек за кадр не уводит ленту на свою высоту",
      speed => {
        // Второй бросок быстрее порога, за которым поправка размера строки
        // пропускается: на вставку этот пропуск распространяться не должен.
        const stand = createStand({ ratio: 3 }, 1, { offset: 4500, props });

        stand.fling(-speed, 5);
        const key = stand.firstWhole();
        const before = stand.topOf(key);

        stand.insertAbove();
        stand.fling(-speed, 1);

        expect(stand.topOf(key) - before).toBeCloseTo(speed, 0);
      },
    );

    it("рост прежней строки выше экрана не компенсируется", () => {
      const stand = createStand({ ratio: 3 }, 1, { props });
      const { offset } = stand.native;

      stand.resizeAbove(260);
      stand.run(20);

      expect(stand.native.offset).toBe(offset);
    });
  });

  describe("компенсация вставки выключена", () => {
    const props = { maintainVisibleContentPositionData: false };

    it("вставка в самом верху показывает новые строки, а не уезжает от них", () => {
      // Замер новой строки — часть её появления, а не «изменение размера»:
      // компенсация размеров держала бы прежнюю строку, хотя вставку просили
      // не компенсировать.
      const stand = createStand({ ratio: 3 }, 1, { offset: 0, props });

      for (let tap = 0; tap < 4; tap++) {
        stand.insertAbove();
        stand.run(20);
        expect(stand.native.offset).toBe(0);
      }
      expect(stand.topOf("m10015")).toBe(0);
    });

    it("в середине смещение тоже остаётся прежним", () => {
      const stand = createStand({ ratio: 3 }, 1, { props });
      const before = stand.native.offset;

      for (let tap = 0; tap < 4; tap++) {
        stand.insertAbove();
        stand.run(20);
      }

      expect(stand.native.offset).toBe(before);
    });

    it("рост прежней строки выше экрана по-прежнему компенсируется", () => {
      const stand = createStand({ ratio: 3 }, 1, { props });
      const key = stand.firstWhole();
      const before = stand.topOf(key);
      const { offset } = stand.native;

      stand.resizeAbove(260);
      stand.run(20);

      expect(stand.topOf(key)).toBeCloseTo(before, 1);
      expect(stand.native.offset).toBeGreaterThan(offset);
    });
  });
});

describe("ListRuntime — плавное изменение размера", () => {
  beforeEach(() => {
    jest.useFakeTimers({ doNotFake: ["queueMicrotask"] });
    globalThis.requestAnimationFrame = (callback: FrameRequestCallback) =>
      setTimeout(() => callback(0), 16) as unknown as number;
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  const ROW = 80;
  const DURATION = 250;

  /** Лента, у которой нативный слой сразу применяет компенсацию. */
  const createStand = (
    props: Partial<IAnchorListRuntimeProps<IRow>> = {},
    { count = 40, offset }: { count?: number; offset?: number } = {},
  ) => {
    let data = rows(count, "m", 0);
    const overrides = {
      getFixedItemSize: undefined,
      drawDistance: 200,
      maintainScrollAtEnd: true,
      maintainScrollAtEndAnimated: true,
      maintainVisibleContentPositionData: true,
      maintainVisibleContentPositionSize: true,
      resizeDuration: DURATION,
      ...props,
    };
    const { store, runtime, adapter } = createRuntime(data, overrides);
    const native = { offset: 0 };
    let adjusted = store.peek("scrollAdjust") ?? 0;

    (adapter.getOffset as jest.Mock).mockImplementation(() => native.offset);
    /** Всё, что изменилось в одном коммите, нативный слой видит разом. */
    let deferred = false;
    const settleNative = () => {
      // Порядок как на устройстве: смещение зажато по новой длине контента ещё
      // до того, как к нему прибавлен сдвиг распорки.
      const next = store.peek("scrollAdjust") ?? 0;

      native.offset = Math.min(native.offset, store.peek("maxScroll") ?? 0);
      native.offset += next - adjusted;
      adjusted = next;
    };

    store.listen("scrollAdjust", () => {
      if (!deferred) settleNative();
    });
    store.listen("maxScroll", () => {
      if (!deferred) settleNative();
    });

    const sizes = new Map<string, number>();
    const measure = () => {
      for (const key of boundKeys(store)) {
        runtime.setItemSize(key, sizes.get(key) ?? ROW);
      }
    };
    const wait = (frames: number) => {
      for (let i = 0; i < frames; i++) {
        measure();
        nextFrame();
      }
    };

    wait(60);
    native.offset = offset ?? Math.max(0, count * ROW - SCROLL_LENGTH);
    runtime.setScroll(native.offset);
    wait(60);

    const containerOf = (key: string) => {
      for (let id = 0; id < (store.peek("numContainers") ?? 0); id++) {
        if (
          store.peek(`containerItemKey${id}`) === key &&
          store.peek(`containerPosition${id}`) !== POSITION_OUT_OF_VIEW
        ) {
          return id;
        }
      }

      return -1;
    };
    const align = () =>
      props.alignItemsAtEnd
        ? Math.max(0, SCROLL_LENGTH - (store.peek("totalSize") ?? 0))
        : 0;
    /** Итоговое место на экране: туда строка доедет. */
    const topOf = (key: string) =>
      store.peek(`containerPosition${containerOf(key)}`)! -
      native.offset +
      align();
    const shiftOf = (key: string) =>
      store.peek(`containerShift${containerOf(key)}`) ?? 0;

    return {
      store,
      runtime,
      adapter,
      wait,
      containerOf,
      topOf,
      shiftOf,
      offset: () => native.offset,
      scrollBy: (delta: number) => {
        native.offset += delta;
        runtime.setScroll(native.offset);
        nextFrame();
      },
      toEnd: () => {
        native.offset = store.peek("maxScroll") ?? 0;
        runtime.setScroll(native.offset);
      },
      /** Рост в том же коммите: замер и всё, что успевает до отрисовки. */
      resize: async (key: string, size: number) => {
        sizes.set(key, size);
        runtime.setItemSize(key, size);
        await Promise.resolve();
      },
      /** Данные и замеры одним коммитом, как после `setState`. */
      change: async (
        next: (current: IRow[]) => IRow[],
        measured: Record<string, number> = {},
        { isSequential = false } = {},
      ) => {
        for (const key of Object.keys(measured)) sizes.set(key, measured[key]!);
        data = next(data);
        deferred = !isSequential;
        runtime.setProps(createProps(data, overrides));
        measure();
        await Promise.resolve();
        await Promise.resolve();
        deferred = false;
        settleNative();
      },
      insert: (extra: IRow[]) => {
        data = [...data, ...extra];
        runtime.setProps(createProps(data, overrides));
      },
      visible: () =>
        boundKeys(store).filter(
          key => topOf(key) + ROW > 0 && topOf(key) < SCROLL_LENGTH,
        ),
    };
  };

  /** Где строки нарисованы, если анимация ещё не тронулась с места. */
  const drawn = (stand: ReturnType<typeof createStand>, keys: string[]) =>
    keys.map(key => stand.topOf(key) + stand.shiftOf(key));

  it.each([
    ["у конца", "m39", undefined, {}],
    ["в середине ленты", "m12", 800, {}],
    ["в середине, без удержания", "m12", 800, { maintainVisible: false }],
  ])(
    "%s: в кадре новой раскладки все строки там, где стояли",
    async (_, key, offset, { maintainVisible = true }: any) => {
      const stand = createStand(
        { maintainVisibleContentPositionSize: maintainVisible },
        { offset },
      );
      const keys = stand.visible();
      const before = drawn(stand, keys);

      await stand.resize(key, ROW + 120);

      drawn(stand, keys).forEach((top, i) =>
        expect(top).toBeCloseTo(before[i]!, 3),
      );
      // И раскладка при этом уже итоговая — ехать есть куда.
      expect(keys.some(row => Math.abs(stand.shiftOf(row)) > 100)).toBe(true);
    },
  );

  it.each([
    ["с удержанием", true],
    ["без удержания", false],
  ])("сжатие у конца ленты, %s: скачка нет", async (_, size) => {
    // Лента упирается в новый конец сама, без компенсации списка.
    const stand = createStand({ maintainVisibleContentPositionSize: size });

    await stand.resize("m38", ROW + 200);
    stand.toEnd();
    stand.wait(60);

    const keys = stand.visible();
    const before = drawn(stand, keys);

    await stand.resize("m38", ROW);
    drawn(stand, keys).forEach((top, i) =>
      expect(top).toBeCloseTo(before[i]!, 3),
    );
    expect(stand.topOf("m39")).toBeCloseTo(SCROLL_LENGTH - ROW, 1);

    // Нижний край строки доезжает вверх, и подрезать её при этом нельзя.
    const id = stand.containerOf("m38");

    expect(stand.store.peek(`containerReveal${id}`)).toBe(0);
    expect(stand.store.peek(`containerClipped${id}`)).toBe(false);
  });

  it("то же на Android: он зажимает смещение после каждого коммита", async () => {
    // iOS видит удаление и рост разом, а Android применяет их по очереди и между
    // ними успевает зажать смещение. Поправка для iOS увела бы низ под панель.
    const stand = createStand({ clampsEachCommit: true });

    await stand.change(
      current => current.filter(row => row.id !== "m38"),
      { m36: ROW + 260 },
      { isSequential: true },
    );

    expect(stand.topOf("m39") + ROW).toBeCloseTo(SCROLL_LENGTH, 1);
  });

  it("правка и удаление соседа одним коммитом: у конца ни дыры, ни нахлёста", async () => {
    // Удаление укорачивает контент, и список ждал, что смещение зажмёт нативный
    // слой. Но в том же коммите сосед вырос, контент стал длиннее прежнего —
    // зажимать было нечего, и под последней строкой оставалась дыра.
    const stand = createStand();

    await stand.change(current => current.filter(row => row.id !== "m38"), {
      m36: ROW + 260,
    });

    expect(stand.topOf("m39") + ROW).toBeCloseTo(SCROLL_LENGTH, 1);
  });

  it("удаление видимой строки: соседи съезжаются, а не прыгают", async () => {
    const stand = createStand();
    const keys = stand.visible().filter(key => key !== "m37");
    const before = drawn(stand, keys);

    await stand.change(current => current.filter(row => row.id !== "m37"));

    drawn(stand, keys).forEach((top, i) =>
      expect(top).toBeCloseTo(before[i]!, 3),
    );
    expect(stand.topOf("m39") + ROW).toBeCloseTo(SCROLL_LENGTH, 1);
  });

  it("вставка между видимыми: соседи раздвигаются, новая открывается", async () => {
    const stand = createStand({}, { offset: 800 });
    const keys = stand.visible();
    const before = drawn(stand, keys);

    await stand.change(
      current => [
        ...current.slice(0, 13),
        { id: "m1300", size: 0 },
        ...current.slice(13),
      ],
      { m1300: ROW },
    );
    stand.wait(1);

    drawn(stand, keys).forEach((top, i) =>
      expect(top).toBeCloseTo(before[i]!, 3),
    );
    const id = stand.containerOf("m1300");

    expect(stand.store.peek(`containerReveal${id}`)).toBe(ROW);
    expect(stand.store.peek(`containerClipped${id}`)).toBe(true);
  });

  it.each([
    ["плавно", DURATION],
    ["без анимации", 0],
  ])(
    "вставка между строками с зазором у конца, %s: низ не проседает",
    async (_, resizeDuration) => {
      // Зазор новой строки сдвигал низ до её замера, замер возвращал только
      // высоту, и остаток лента доезжала анимацией: вниз и обратно.
      const stand = createStand({ gap: 8, resizeDuration });

      stand.toEnd();
      stand.wait(60);

      const place = () => stand.topOf("m39") + stand.shiftOf("m39");
      const before = place();

      stand.store.listen("totalSize", () =>
        expect(stand.store.peek("totalSize")).not.toBe(40 * ROW + 40 * 8),
      );
      await stand.change(
        current => [
          ...current.slice(0, 38),
          { id: "m1300", size: 0 },
          ...current.slice(38),
        ],
        { m1300: ROW },
      );
      expect(place()).toBeCloseTo(before, 3);
      stand.wait(30);

      expect(stand.topOf("m39") + ROW).toBeCloseTo(SCROLL_LENGTH, 1);
    },
  );

  it("без прижатия к концу раскладка слой не сдвигает", () => {
    const stand = createStand({}, { count: 3 });

    expect(stand.store.peek("alignSize") ?? 0).toBe(0);
  });

  it("новое сообщение у конца и история сверху приезжают скроллом, как прежде", async () => {
    const stand = createStand();

    await stand.change(current => [...current, { id: "m900", size: 0 }]);
    stand.wait(2);
    expect(stand.shiftOf("m39")).toBe(0);

    await stand.change(current => [
      ...Array.from({ length: 20 }, (_, i) => ({
        id: `m${1000 + i}`,
        size: 0,
      })),
      ...current,
    ]);
    stand.wait(2);
    expect(stand.shiftOf("m39")).toBe(0);
  });

  it("подмена данных целиком не анимируется", async () => {
    const stand = createStand();

    await stand.change(() =>
      Array.from({ length: 40 }, (_, i) => ({ id: `m${500 + i}`, size: 0 })),
    );
    stand.wait(3);

    expect(
      stand.visible().every(key => Math.abs(stand.shiftOf(key)) < 0.01),
    ).toBe(true);
  });

  it("поворот экрана — не рост строк: раскладка меняется сразу", async () => {
    // Переверстались все строки разом, и поехали бы они кто куда.
    const stand = createStand({}, { offset: 800 });

    stand.runtime.setScrollSize(400, SCROLL_LENGTH);
    stand.wait(60);
    stand.runtime.setScrollSize(800, SCROLL_LENGTH);
    await stand.resize("m12", ROW + 120);
    expect(stand.shiftOf("m13")).toBe(0);

    // Дальше строки растут как обычно.
    stand.wait(60);
    await stand.resize("m12", ROW);
    expect(Math.abs(stand.shiftOf("m13"))).toBeGreaterThan(100);
  });

  it("клавиатура меняет высоту вьюпорта — это не поворот", async () => {
    const stand = createStand({}, { offset: 800 });

    stand.runtime.setScrollSize(400, SCROLL_LENGTH);
    stand.wait(60);
    stand.runtime.setScrollLength(SCROLL_LENGTH - 100);
    stand.runtime.setScrollSize(400, SCROLL_LENGTH - 100);
    await stand.resize("m12", ROW + 120);

    expect(Math.abs(stand.shiftOf("m13"))).toBeGreaterThan(100);
  });

  it("рост строки за кадром соседей не анимирует", async () => {
    const stand = createStand({}, { offset: 800 });

    for (const key of ["m8", "m17"]) {
      await stand.resize(key, ROW + 120);
      stand
        .visible()
        .forEach(row => expect(stand.shiftOf(row)).toBeCloseTo(0, 3));
      expect(clippedByKey(stand.store, key)).not.toBeUndefined();
      expect(
        stand.store.peek(`containerReveal${stand.containerOf(key)}`) ?? 0,
      ).toBe(0);
    }
  });

  it("сразу после прыжка строки уточняются без анимации", async () => {
    const stand = createStand({}, { offset: 800 });

    stand.runtime.scrollToKey({ key: "m25" });
    stand.wait(4);
    stand.scrollBy(stand.runtime.getScroll() - stand.offset());

    const key = "m27";

    expect(stand.visible()).toContain(key);

    await stand.resize(key, ROW + 90);

    expect(
      stand.store.peek(`containerReveal${stand.containerOf(key)}`) ?? 0,
    ).toBe(0);
  });

  it("правка и новые данные в одной задаче: строки там, где стояли", async () => {
    const stand = createStand({}, { offset: 800 });
    const keys = stand.visible().filter(key => key !== "m14");
    const before = drawn(stand, keys);

    // Замер уже снял места, а данные пришли раньше его применения.
    stand.runtime.setItemSize("m12", ROW + 60);
    await stand.change(current => current.filter(row => row.id !== "m14"), {
      m12: ROW + 60,
    });

    drawn(stand, keys).forEach((top, i) =>
      expect(top).toBeCloseTo(before[i]!, 3),
    );
  });

  it("рост, начатый после удаления, с ним не складывается", async () => {
    // Коммит с удалением уже ушёл, и нативный слой зажал смещение сам.
    const stand = createStand();

    await stand.change(current => current.filter(row => row.id !== "m38"));
    jest.advanceTimersByTime(1);
    await stand.resize("m36", ROW + 260);

    expect(stand.topOf("m39") + ROW).toBeCloseTo(SCROLL_LENGTH, 1);
  });

  it("без прилипания к концу правка держит верх, а не низ", async () => {
    const stand = createStand({ maintainScrollAtEnd: false });
    const first = stand.visible().find(key => stand.topOf(key) >= 0)!;
    const top = stand.topOf(first);

    await stand.resize("m38", ROW + 60);

    expect(stand.topOf(first)).toBeCloseTo(top, 1);
  });

  it("сжавшаяся посреди роста строка больше не подрезается", async () => {
    // Окно, доезжающее снизу, срезало бы ей верх.
    const stand = createStand({}, { offset: 800 });

    await stand.resize("m13", ROW + 120);
    expect(clippedByKey(stand.store, "m13")).toBe(true);
    await stand.resize("m13", ROW);

    expect(clippedByKey(stand.store, "m13")).toBe(false);
  });

  it("новая порция продлевает переход, а в конце лишнего не остаётся", async () => {
    const stand = createStand({ drawDistance: 0 });
    const top = stand.visible()[0]!;

    await stand.resize("m39", ROW + 200);
    stand.wait(10);
    await stand.resize("m39", ROW + 260);
    stand.wait(10);

    // Первый переход уже кончился бы, но строка ещё едет.
    expect(stand.containerOf(top)).not.toBe(-1);
    expect(clippedByKey(stand.store, "m39")).toBe(true);

    stand.wait(30);
    expect(clippedByKey(stand.store, "m39")).toBe(false);
    expect(stand.visible()).not.toContain(top);
  });

  it("новая порция посреди перехода не сдвигает строки скачком", async () => {
    const stand = createStand();
    const keys = stand.visible();

    for (let step = 1; step <= 6; step++) {
      const before = drawn(stand, keys);

      await stand.resize("m39", ROW + step * 20);
      drawn(stand, keys).forEach((top, i) =>
        expect(top).toBeCloseTo(before[i]!, 3),
      );
      stand.wait(3);
    }

    // Лента всё это время у конца сама, без догоняющего скролла.
    expect(stand.adapter.scrollToEnd).not.toHaveBeenCalled();
    expect(stand.topOf("m39")).toBeCloseTo(SCROLL_LENGTH - ROW - 120, 1);
  });

  it("короткий прижатый к концу чат растёт вверх, а не вниз", async () => {
    const stand = createStand({ alignItemsAtEnd: true }, { count: 3 });
    const keys = ["m0", "m1", "m2"];
    const before = drawn(stand, keys);

    await stand.resize("m1", ROW + 60);

    drawn(stand, keys).forEach((top, i) =>
      expect(top).toBeCloseTo(before[i]!, 3),
    );
    expect(stand.shiftOf("m2")).toBeCloseTo(0);
    expect(stand.shiftOf("m0")).toBeCloseTo(60);
  });

  it.each([
    ["плавно", DURATION],
    ["без анимации", 0],
  ])(
    "короткий чат, вставка и удаление, %s: низ стоит в каждом коммите",
    async (_, resizeDuration) => {
      // Без анимации прижатие целиком считал UI-поток, а о новой высоте он
      // узнаёт кадром позже: низ чата падал на высоту вставки и возвращался.
      const stand = createStand(
        { alignItemsAtEnd: true, gap: 8, resizeDuration },
        { count: 3 },
      );
      const bottom = () =>
        stand.store.peek(`containerPosition${stand.containerOf("m2")}`)! +
        (stand.store.peek("alignSize") ?? 0) +
        ROW;

      expect(bottom()).toBeCloseTo(SCROLL_LENGTH, 3);

      await stand.change(
        ([first, ...others]) => [first!, { id: "m1300", size: 0 }, ...others],
        { m1300: ROW },
      );
      stand.wait(1);
      expect(bottom()).toBeCloseTo(SCROLL_LENGTH, 3);

      await stand.change(current => current.filter(row => row.id !== "m1"));
      stand.wait(1);
      expect(bottom()).toBeCloseTo(SCROLL_LENGTH, 3);
    },
  );

  describe("короткий чат, вставка посреди хода клавиатуры", () => {
    const createShort = (count: number) => {
      const stand = createStand(
        { alignItemsAtEnd: true, resizeDuration: 0 },
        { count },
      );
      let align = { inset: 0, motion: 0 };
      const total = () => stand.store.peek("totalSize")!;
      const place = (inset: number) =>
        Math.max(0, SCROLL_LENGTH - total() - inset);

      stand.runtime.setAlignReader(() => align);

      return {
        ...stand,
        /** Клавиатура встала: UI-поток довёл слой до места трансформом. */
        setInset: (inset: number) => {
          align = {
            inset,
            motion: place(inset) - stand.store.peek("alignSize")!,
          };
        },
        /** Где слой нарисован, пока UI-поток о новой раскладке не знает. */
        drawnAt: () => stand.store.peek("alignSize")! + align.motion,
        place,
        insert: () =>
          stand.change(
            ([first, ...others]) => [
              first!,
              { id: "m1300", size: 0 },
              ...others,
            ],
            { m1300: ROW },
          ),
      };
    };

    // UI-поток узнаёт о новой раскладке в другом кадре. Меняй она и его часть —
    // на этот кадр низ улетал бы: на путь клавиатуры или на остаток прижатия.
    it.each([
      ["чат помещается над ней", 3, 120],
      ["перестал помещаться от этой вставки", 3, 240],
      ["уже не помещался, но без неё помещается", 3, 300],
      ["не помещается и без неё", 6, 300],
    ])("%s: слой на месте в том же коммите", async (_, count, inset) => {
      const stand = createShort(count);

      stand.setInset(inset);
      expect(stand.drawnAt()).toBeCloseTo(stand.place(inset), 3);
      await stand.insert();
      stand.wait(1);

      expect(stand.drawnAt()).toBeCloseTo(stand.place(inset), 3);
    });

    it("удаление, после которого чат снова помещается", async () => {
      const stand = createShort(7);

      stand.setInset(60);
      await stand.change(current => current.slice(0, 3));
      stand.wait(1);

      expect(stand.place(60)).toBeGreaterThan(0);
      expect(stand.drawnAt()).toBeCloseTo(stand.place(60), 3);
    });

    it("клавиатура закрылась — прижатие не накапливает ошибку", async () => {
      const stand = createShort(3);

      for (const inset of [300, 0, 180, 420, 0]) {
        stand.setInset(inset);
        await stand.insert();
        stand.wait(1);
        expect(stand.drawnAt()).toBeCloseTo(stand.place(inset), 3);
      }
    });

    it("высота контента пришла раньше раскладки — низ ждёт строк", () => {
      // Распорка под клавиатуру растёт каждый кадр, и её замер попадал между
      // замером новой строки и раскладкой: чат поднимался на высоту вставки, а
      // строки получали свои места только следующим кадром.
      const { store, runtime } = createShort(3);
      const bottom = () =>
        [0, 1, 2, 3]
          .map(id => ({
            key: store.peek(`containerItemKey${id}`),
            position: store.peek(`containerPosition${id}`)!,
          }))
          .find(({ key }) => key === "m2")!.position +
        store.peek("alignSize")! +
        ROW;

      expect(bottom()).toBeCloseTo(SCROLL_LENGTH, 3);

      runtime.setItemSize("m0", ROW + 58);
      runtime.setContentSize(3 * ROW + 150);
      expect(bottom()).toBeCloseTo(SCROLL_LENGTH, 3);

      nextFrame();
      expect(store.peek("alignSize")).toBe(SCROLL_LENGTH - 3 * ROW - 58);
      expect(bottom()).toBeCloseTo(SCROLL_LENGTH, 3);
    });

    it("отступ учтён с первой раскладки", () => {
      // Иначе короткий чат открывался ниже своего места на весь отступ и
      // поднимался, когда о нём узнавал UI-поток.
      const store = new ListStore();
      const runtime = new ListRuntime<IRow>(
        store,
        createProps(rows(3), { alignItemsAtEnd: true }),
      );

      runtime.setAlignReader(() => ({ inset: 40, motion: 0 }));
      runtime.setScrollLength(SCROLL_LENGTH);

      expect(store.peek("alignSize")).toBe(SCROLL_LENGTH - 3 * ITEM_SIZE - 40);
    });
  });

  it("лента, доехавшая до конца посреди ответа, дальше держит низ", async () => {
    // Доехала — ещё не значит «стоит»: покой наступает по паузе в событиях. Рост
    // в этом промежутке запускал доезд, доезд продлевал сам себя, и весь остаток
    // ответа лента догоняла конец рывками.
    const stand = createStand();

    stand.runtime.onGestureBegin();
    stand.scrollBy(-200);
    stand.scrollBy(-200);
    stand.wait(20);
    stand.scrollBy(200);
    stand.runtime.onGestureEnd();
    stand.scrollBy(100);
    stand.toEnd();

    for (let step = 1; step <= 6; step++) {
      await stand.resize("m39", ROW + step * 20);
      stand.wait(3);
      expect(stand.topOf("m39") + ROW + step * 20).toBeCloseTo(
        SCROLL_LENGTH,
        0,
      );
    }

    stand.wait(60);
    expect(stand.adapter.scrollToEnd).not.toHaveBeenCalled();
    expect(stand.topOf("m39") + ROW + 120).toBeCloseTo(SCROLL_LENGTH, 0);
  });

  it("рост на подъезде к концу не перебивает инерцию", async () => {
    // Доезд, запущенный здесь, остановил бы её рывком и дальше догонял бы
    // каждую порцию. До конца при этом остаётся столько же, сколько было.
    const stand = createStand();
    const left = () => stand.runtime.getContentSize() - stand.offset();

    stand.runtime.onGestureBegin();
    stand.scrollBy(-200);
    stand.wait(20);
    stand.scrollBy(100);
    stand.runtime.onGestureEnd();
    stand.scrollBy(60);

    const before = left();

    await stand.resize("m39", ROW + 20);
    expect(left()).toBeCloseTo(before, 1);
    stand.scrollBy(20);
    await stand.resize("m39", ROW + 40);
    expect(left()).toBeCloseTo(before - 20, 1);
    stand.wait(2);
    expect(stand.adapter.scrollToEnd).not.toHaveBeenCalled();

    // Инерции до конца не хватило — остаток добирается, когда лента встала.
    stand.wait(40);
    expect(stand.adapter.scrollToEnd).toHaveBeenCalledTimes(1);
  });

  it("строка над экраном ужалась сразу после прыжка к концу: низ на месте", () => {
    // Смещение за укоротившимся контентом зажимает нативный слой. Раскладка
    // принимала этот сдвиг на себя, и все строки оставались ниже на его величину —
    // последнее сообщение уезжало под панель ввода.
    const stand = createStand({ resizeDuration: 0 });

    stand.scrollBy(-60);
    stand.toEnd();
    stand.runtime.setItemSize("m31", ROW - 50);
    nextFrame();

    expect(stand.store.peek("heldShift")).toBe(0);
    expect(stand.topOf("m39") + ROW).toBeCloseTo(SCROLL_LENGTH, 1);
  });

  it("накопленный сдвиг ждёт конца хода", async () => {
    // Лента после прыжка затихла, но смещение ещё ведёт ход. Отданный наперерез
    // сдвиг он же и затирал: строка вставала мимо цели.
    const stand = createStand({}, { offset: 1600 });
    let isGliding = true;

    stand.adapter.isGliding = () => isGliding;
    stand.scrollBy(10);
    await stand.resize("m17", ROW + 40);
    expect(stand.store.peek("heldShift")).toBe(40);

    stand.wait(40);
    expect(stand.store.peek("heldShift")).toBe(40);

    // Лента уже стоит, а ход ещё держит её: сдвиг и тут принимает раскладка.
    await stand.resize("m17", ROW + 60);
    stand.wait(1);
    expect(stand.store.peek("heldShift")).toBe(60);
    expect(stand.store.peek("scrollAdjust")).toBe(0);

    isGliding = false;
    stand.wait(20);
    expect(stand.store.peek("heldShift")).toBe(0);
  });

  it("сдвиг, накопленный под ходом в покое, отдаётся без нового события", async () => {
    // Лента затихла раньше замера: напоминание покоя уже прошло, и сдвиг висел
    // бы в раскладке до следующего касания.
    const stand = createStand({}, { offset: 1600 });
    let isGliding = true;

    stand.adapter.isGliding = () => isGliding;
    stand.wait(40);
    await stand.resize("m17", ROW + 40);
    expect(stand.store.peek("heldShift")).toBe(40);

    isGliding = false;
    stand.wait(20);
    expect(stand.store.peek("heldShift")).toBe(0);
    expect(stand.store.peek("scrollAdjust")).toBe(40);
  });

  it("сдвиг, отданный у конца, не применяется дважды", async () => {
    // Строка выше экрана ужалась на ходу, лента доехала до конца и встала. Контент
    // при отдаче становится короче, и нативный слой зажимает смещение сам — со
    // сдвигом сверху лента вставала, не доезжая до конца.
    const stand = createStand();

    stand.runtime.onGestureBegin();
    stand.scrollBy(-200);
    stand.scrollBy(-200);
    stand.runtime.onGestureEnd();
    stand.scrollBy(100);
    await stand.resize("m27", ROW - 16);
    stand.scrollBy(100);
    expect(stand.store.peek("heldShift")).toBe(-16);
    stand.toEnd();
    stand.wait(40);

    expect(stand.store.peek("heldShift")).toBe(0);
    expect(stand.offset()).toBeCloseTo(stand.store.peek("maxScroll")!, 1);
    expect(stand.topOf("m39") + ROW).toBeCloseTo(SCROLL_LENGTH, 1);
  });

  it("дробный остаток собственного сдвига — не движение прочь от конца", async () => {
    // Событие о своём сдвиге приходит с округлением — на Android до физического
    // пикселя. Разница читалась как «ленту уводят», и рост у конца оставался без
    // удержания.
    const stand = createStand();

    await stand.resize("m39", ROW + 20.2);
    stand.scrollBy(-0.38);
    await stand.resize("m39", ROW + 40.4);

    // Точка — это сам остаток и округление сдвига; без удержания было бы 20.
    expect(
      Math.abs(stand.topOf("m39") + ROW + 40.4 - SCROLL_LENGTH),
    ).toBeLessThan(1);
  });

  it.each([
    ["последнее сообщение выросло", "m39", ROW + 120],
    ["строка выше экрана уточнилась", "m30", ROW + 40],
  ])("отступ везёт ленту вниз, а %s: низ держится", async (_, key, size) => {
    // Клавиатура закрывается, и смещение едет к началу. Список принимал это за
    // пользователя, уходящего от конца, и отключал прилипание.
    const stand = createStand();

    stand.scrollBy(-20);
    await stand.resize(key, size);
    stand.wait(2);

    const left = stand.store.peek("maxScroll")! - stand.offset();

    expect(left).toBeCloseTo(20, 0);
  });

  it.each([
    ["дробный остаток собственного сдвига", -0.38, 0],
    ["событие о собственном сдвиге вверх", 0, -40],
  ])("после броска к концу %s прилипания не снимает", async (_, tail, own) => {
    // Жест кончился, но лента ещё «ведома» им, и направление последнего события
    // читалось как уход от конца: ответ бота уезжал под панель.
    const stand = createStand();

    stand.runtime.onGestureBegin();
    stand.scrollBy(-30);
    stand.scrollBy(30);
    stand.runtime.onGestureEnd();
    if (own !== 0) await stand.resize("m30", ROW + own);
    stand.scrollBy(tail);
    await stand.resize("m39", ROW + 120);
    stand.wait(2);

    expect(
      Math.abs(stand.topOf("m39") + ROW + 120 - SCROLL_LENGTH),
    ).toBeLessThan(1);
  });

  it("давний жест закрывающейся клавиатуре не помеха", async () => {
    const stand = createStand();

    stand.runtime.onGestureBegin();
    stand.scrollBy(-30);
    stand.scrollBy(30);
    stand.runtime.onGestureEnd();
    stand.wait(60);
    stand.scrollBy(-20);
    await stand.resize("m39", ROW + 120);
    stand.wait(2);

    expect(stand.store.peek("maxScroll")! - stand.offset()).toBeCloseTo(20, 0);
  });

  it("палец у самого конца рост не перехватывает", async () => {
    const stand = createStand();

    stand.runtime.onGestureBegin();
    stand.scrollBy(-30);

    const top = stand.topOf("m38");

    await stand.resize("m39", ROW + 40);
    stand.wait(2);

    expect(stand.topOf("m38")).toBeCloseTo(top, 1);
  });

  it("чат, переросший экран, держит низ без догоняющего скролла", async () => {
    // Пока контент короче экрана, до конца — меньше нуля. Доезд, запущенный по
    // такому расстоянию, считался бы идущим и отобрал бы низ у следующих порций.
    const stand = createStand({ alignItemsAtEnd: true }, { count: 3 });

    for (let step = 1; step <= 25; step++) {
      await stand.resize("m2", ROW + step * 20);
      stand.wait(4);

      const bottom = stand.topOf("m2") + ROW + step * 20;

      expect(bottom).toBeCloseTo(SCROLL_LENGTH, 0);
    }

    expect(stand.adapter.scrollToEnd).not.toHaveBeenCalled();
  });

  it("строки, которые выталкивает за экран, живут до конца перехода", async () => {
    const stand = createStand({ drawDistance: 0 });
    const top = stand.visible()[0]!;

    await stand.resize("m39", ROW + 400);
    expect(stand.containerOf(top)).not.toBe(-1);
    stand.wait(4);
    expect(stand.containerOf(top)).not.toBe(-1);
  });

  it("выросшая строка подрезана, пока открывается, и только тогда", async () => {
    const stand = createStand();
    const clipped = () =>
      stand.store.peek(`containerClipped${stand.containerOf("m38")}`);

    await stand.resize("m38", ROW + 60);
    expect(clipped()).toBe(true);
    expect(stand.store.peek(`containerReveal${stand.containerOf("m38")}`)).toBe(
      60,
    );

    stand.wait(Math.ceil(DURATION / 16) + 2);
    expect(clipped()).toBe(false);
  });

  it("новые строки снизу едут вместе с соседками, а не ложатся на них", async () => {
    // Высокая строка сжалась: снизу подтянулись те, что не были смонтированы.
    const stand = createStand({ drawDistance: 0 }, { offset: 800 });

    await stand.resize("m12", ROW + 380);
    stand.wait(30);
    await stand.resize("m12", ROW);

    const order = boundKeys(stand.store)
      .filter(key => stand.containerOf(key) !== -1)
      .sort((a, b) => Number(a.slice(1)) - Number(b.slice(1)))
      .filter(key => Number(key.slice(1)) > 12);
    const moves = order.map(key => stand.shiftOf(key));

    expect(order.length).toBeGreaterThan(3);
    // Одинаковый остаток пути у всех, кто ниже.
    const base = drawn(stand, order);

    for (let i = 1; i < base.length; i++) {
      expect(base[i]! - base[i - 1]!).toBeCloseTo(ROW, 1);
    }
    expect(moves.length).toBe(order.length);
  });

  it("уточнение оценки и новые сообщения не анимируются", () => {
    const stand = createStand();

    stand.insert(rows(1, "new", 0));
    stand.wait(20);

    expect(stand.containerOf("new0")).not.toBe(-1);
    expect(stand.shiftOf("new0")).toBe(0);
    expect(stand.shiftOf("m38")).toBe(0);
  });

  it("без пропа раскладка меняется как прежде", async () => {
    const stand = createStand({ resizeDuration: 0 });

    await stand.resize("m39", ROW + 60);
    stand.wait(2);
    expect(stand.shiftOf("m38")).toBe(0);
  });
});

describe("ListRuntime — удержание позиции под шапкой", () => {
  beforeEach(() => {
    jest.useFakeTimers();
    globalThis.requestAnimationFrame = (callback: FrameRequestCallback) =>
      setTimeout(() => callback(0), 16) as unknown as number;
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it("список с шапкой стоит в самом верху — новая строка его не толкает", () => {
    // Верх списка — это минус высота шапки, а не ноль: иначе компенсация
    // «поднимала» бы ленту на шапку, а нативный слой возвращал её обратно.
    const data = rows(2);
    const { store, runtime } = createRuntime(data, {
      maintainVisibleContentPositionData: true,
      maintainVisibleContentPositionSize: true,
    });

    runtime.setHeaderSize(8);
    runtime.setContentSize(8 + 2 * ITEM_SIZE + 400);
    runtime.setScroll(0);
    rest();

    const before = store.peek("scrollAdjust") ?? 0;

    runtime.setProps(
      createProps([...data, ...rows(1, "new")], {
        maintainVisibleContentPositionData: true,
        maintainVisibleContentPositionSize: true,
      }),
    );
    rest();

    expect(store.peek("scrollAdjust") ?? 0).toBe(before);
  });
});

describe("ListRuntime — ответ, растущий у конца", () => {
  beforeEach(() => {
    jest.useFakeTimers();
    globalThis.requestAnimationFrame = (callback: FrameRequestCallback) =>
      setTimeout(() => callback(0), 16) as unknown as number;
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  const LAST = "k9";

  /** Лента стоит у конца; последняя строка растёт замерами. */
  const createAnswer = (
    overrides: Partial<IAnchorListRuntimeProps<IRow>> = {},
  ) => {
    const list = createRuntime(rows(10), {
      getFixedItemSize: undefined,
      maintainScrollAtEnd: true,
      maintainScrollAtEndAnimated: true,
      maintainVisibleContentPositionData: true,
      maintainVisibleContentPositionSize: true,
      drawDistance: 1000,
      ...overrides,
    });
    const { store, runtime, adapter } = list;
    const getHeight = () =>
      (store.peek("totalSize") ?? 0) +
      (store.peek("anchoredEndSpaceSize") ?? 0);

    for (let i = 0; i < 10; i++) runtime.setItemSize(`k${i}`, ITEM_SIZE);
    rest();
    runtime.setContentSize(getHeight());
    (adapter.getOffset as jest.Mock).mockReturnValue(
      getHeight() - SCROLL_LENGTH,
    );
    runtime.setScroll(getHeight() - SCROLL_LENGTH);
    rest();
    (adapter.scrollToEnd as jest.Mock).mockClear();

    return { ...list, getHeight };
  };

  /** Вопрос — предпоследняя строка, поднятая к верхней кромке. */
  const anchored = { anchoredEndSpace: { anchorIndex: 8 } };

  it("пока место под ответ зарезервировано, лента не двигается", () => {
    // Держи список низ растущей строки — вопрос уползал бы вверх на каждой
    // строке ответа и падал обратно, когда распорка сожмётся.
    const { store, runtime, adapter } = createAnswer(anchored);
    const before = store.peek("scrollAdjust");

    for (const size of [130, 220, 340]) {
      runtime.setItemSize(LAST, size);
      rest();
    }

    expect(store.peek("scrollAdjust")).toBe(before);
    expect(adapter.scrollToEnd).not.toHaveBeenCalled();
    // Высота контента не меняется, и нативный слой о ней молчит: списку надо
    // самому помнить, что рост съела распорка, — иначе лента «ушла от конца».
    expect(store.peek("distanceFromEnd")).toBeLessThanOrEqual(0);
    expect(store.peek("isWithinMaintainScrollAtEndThreshold")).toBe(true);
  });

  it("подвал — тоже контент под якорем", () => {
    const { store, runtime } = createAnswer(anchored);
    const before = store.peek("anchoredEndSpaceSize") ?? 0;

    runtime.setFooterSize(8);

    expect(store.peek("anchoredEndSpaceSize")).toBe(before - 8);
  });

  it("распорка сжимается вместе с ростом строки, а не следом", () => {
    const { store, runtime, getHeight } = createAnswer(anchored);
    const height = getHeight();
    const heights: number[] = [];

    store.listen("totalSize", () => heights.push(getHeight()));
    runtime.setItemSize(LAST, 160);
    rest();

    expect(heights.length).toBeGreaterThan(0);
    expect(new Set(heights)).toEqual(new Set([height]));
  });

  it("ответ перерос распорку — лента едет к концу", () => {
    const { store, runtime, adapter } = createAnswer(anchored);

    runtime.setItemSize(LAST, 700);
    rest();

    expect(store.peek("anchoredEndSpaceSize")).toBe(0);
    expect(adapter.scrollToEnd).toHaveBeenCalledWith(true);
  });

  it("без growth низ растущей строки держится на месте", () => {
    const { store, runtime } = createAnswer();
    const before = store.peek("scrollAdjust") ?? 0;

    runtime.setItemSize(LAST, 130);
    rest();

    expect((store.peek("scrollAdjust") ?? 0) - before).toBe(30);
  });

  it("growth: follow — рост не толкает ленту, за концом она едет сама", () => {
    const { store, runtime, adapter } = createAnswer({
      maintainScrollAtEndGrowth: "follow",
    });
    const before = store.peek("scrollAdjust");

    runtime.setItemSize(LAST, 130);
    rest();

    expect(store.peek("scrollAdjust")).toBe(before);
    expect(adapter.scrollToEnd).toHaveBeenCalledWith(true);
  });
});
