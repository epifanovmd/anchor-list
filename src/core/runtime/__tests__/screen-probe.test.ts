import { ContainerPool, ListMetrics } from "../../../model";
import type { IListCoverage, IPaintMarks, IScreenNode } from "../../../perf";
import type { AnchorListStickyEdge } from "../../../types";
import type { IScreenJump, ITrackedRow } from "../screen-probe";
import { ScreenProbe } from "../screen-probe";

const ROW = 100;
const VIEWPORT = 300;

const node = (): IScreenNode => ({ measureInWindow: jest.fn() });

const setup = ({ count = 10, isListening = true } = {}) => {
  const metrics = new ListMetrics({ estimatedItemSize: ROW });
  const pool = new ContainerPool();
  const state = {
    dataMark: undefined as number | undefined,
    isFollowingEnd: false,
    isLayoutPending: false,
    isRevealed: true,
    isTouching: false,
    scroll: 0,
    sticky: [] as number[],
  };
  const setItems = (keys: string[]) =>
    metrics.setItems(
      keys,
      keys.map(() => ""),
    );
  const bind = (keys: string[]) =>
    pool.allocate(
      keys.map(key => ({
        index: metrics.getIndexByKey(key)!,
        key,
        stickyEdge: null as AnchorListStickyEdge | null,
        type: "",
      })),
      key => metrics.getIndexByKey(key),
    );
  const keys = Array.from({ length: count }, (_, index) => `k${index}`);

  setItems(keys);
  keys.forEach(key => metrics.setMeasuredSize(key, ROW));
  bind(keys);

  const probe = new ScreenProbe({
    getContentOrigin: () => 50,
    getScroll: () => state.scroll,
    getVisibleLength: () => VIEWPORT,
    isFollowingEnd: () => state.isFollowingEnd,
    isLayoutPending: () => state.isLayoutPending,
    isRevealed: () => state.isRevealed,
    isSticky: index => state.sticky.includes(index),
    isTouching: () => state.isTouching,
    metrics,
    pool,
    takeDataMark: () => {
      const { dataMark } = state;

      state.dataMark = undefined;

      return dataMark;
    },
  });
  const coverages: IListCoverage[] = [];
  const paints: IPaintMarks[] = [];
  const tracked: (ITrackedRow | undefined)[] = [];
  const nodes: (IScreenNode | undefined)[] = [];
  const jumps: IScreenJump[] = [];
  const listen = () =>
    probe.setListener({
      onCoverage: next => coverages.push(next),
      onJump: jump => jumps.push(jump),
      onPaint: marks => paints.push(marks),
      onTrack: (row, rowNode) => {
        tracked.push(row);
        nodes.push(rowNode);
      },
    });

  if (isListening) listen();

  return {
    bind,
    coverages,
    jumps,
    keys,
    listen,
    metrics,
    nodes,
    paints,
    pool,
    probe,
    setItems,
    state,
    tracked,
    /** Коммит React и пауза, после которой выбирается строка. */
    settle: (ms = 200) => {
      probe.onLayout();
      jest.runAllTicks();
      jest.advanceTimersByTime(ms);
    },
  };
};

describe("ScreenProbe", () => {
  beforeEach(() => {
    jest.useFakeTimers({ now: 1000 });
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it("без замера молчит, а включённый посреди жизни сразу видит экран", () => {
    const { coverages, listen, settle } = setup({ isListening: false });

    settle();
    expect(coverages).toEqual([]);

    listen();
    jest.runAllTicks();
    expect(coverages).toEqual([{ end: 1050, segments: [50, 1050], start: 50 }]);
  });

  it("две раскладки одной задачи докладывает после коммита второй", () => {
    const { coverages, metrics, probe } = setup();

    jest.runAllTicks();
    coverages.length = 0;
    probe.onLayout();
    // React ставит свою микрозадачу между ними: к первой на экране ещё прежнее.
    queueMicrotask(() => metrics.setMeasuredSize("k0", ROW + 40));
    probe.onLayout();
    jest.runAllTicks();

    expect(coverages).toEqual([{ end: 1090, segments: [50, 1090], start: 50 }]);
  });

  describe("путь данных до экрана", () => {
    /** Что показано последней раскладкой. */
    const takePaint = ({ paints }: ReturnType<typeof setup>) => paints.pop();

    it("кончается, когда видимое нарисовано и измерено", () => {
      const list = setup();

      list.settle();
      list.setItems(["new", ...list.keys]);
      list.metrics.markPending("new");
      list.probe.onDataChange();
      jest.advanceTimersByTime(10);
      list.settle();
      // Новая строка ещё ждёт замера: на экране её нет.
      expect(takePaint(list)).toBeUndefined();

      list.metrics.setMeasuredSize("new", ROW);
      list.settle();
      // Измерена, но контейнера не получила.
      expect(takePaint(list)).toBeUndefined();

      list.bind(["new", ...list.keys]);
      list.state.isLayoutPending = true;
      list.settle();
      // Замеры накоплены, места строк ещё прежние.
      expect(takePaint(list)).toBeUndefined();

      list.state.isLayoutPending = false;
      list.settle();
      expect(takePaint(list)?.changedAt).toBe(1200);

      list.settle();
      expect(takePaint(list)).toBeUndefined();
    });

    it("новое сообщение за нижней границей — тоже путь до экрана", () => {
      const list = setup({ count: 3 });

      list.setItems([...list.keys, "new"]);
      list.metrics.markPending("new");
      list.probe.onDataChange();
      list.settle();

      expect(takePaint(list)).toBeUndefined();
    });

    it("считается от первых данных, которых пользователь ещё не дождался", () => {
      const list = setup();

      list.probe.onDataChange();
      jest.advanceTimersByTime(40);
      list.probe.onDataChange();
      list.settle();

      expect(takePaint(list)?.changedAt).toBe(1000);
    });

    it("с отметкой приложения — от неё", () => {
      const list = setup();

      list.state.dataMark = 940;
      list.probe.onDataChange();
      list.settle();

      expect(takePaint(list)?.changedAt).toBe(940);
    });

    it("открытие считается от монтирования — и один раз", () => {
      const list = setup();

      list.state.isRevealed = false;
      jest.advanceTimersByTime(60);
      list.settle();
      expect(takePaint(list)).toBeUndefined();

      list.state.isRevealed = true;
      list.probe.onReveal();
      list.settle();
      expect(takePaint(list)?.openedAt).toBe(1000);

      list.settle();
      expect(takePaint(list)).toBeUndefined();
    });
  });

  describe("строка под наблюдением", () => {
    it("первая видимая целиком: её вставка сдвигать не вправе", () => {
      const list = setup();
      const rowNode = node();

      list.probe.addNode(3, rowNode);
      list.state.scroll = 250;
      list.settle();

      expect(list.tracked.at(-1)).toEqual({
        epoch: 0,
        id: 3,
        isHeld: true,
        key: "k3",
      });
      expect(list.nodes.at(-1)).toBe(rowNode);
    });

    it("строка ровно у кромки — первая, хотя смещение округлено до пикселя", () => {
      // Android отдаёт смещение в пикселях. Возьмись проба за следующую — вставка
      // между ними законно сдвинула бы её и попала в отчёт ошибкой.
      const list = setup();

      list.state.scroll = 300.3;
      list.settle();

      expect(list.tracked.at(-1)?.key).toBe("k3");
    });

    it("у конца — последняя, и ехать ей можно", () => {
      const list = setup();

      list.state.isFollowingEnd = true;
      list.state.scroll = 700;
      list.settle();

      expect(list.tracked.at(-1)).toMatchObject({
        isHeld: false,
        key: "k9",
      });
    });

    it("прилипающую не берёт: её двигает прилипание", () => {
      const list = setup();

      list.state.sticky = [0, 1];
      list.settle();

      expect(list.tracked.at(-1)?.key).toBe("k2");
    });

    it("выбирается в покое, а не посреди изменения", () => {
      const list = setup();

      list.settle(100);
      list.settle(100);
      expect(list.tracked).toEqual([]);

      jest.advanceTimersByTime(60);
      expect(list.tracked).toHaveLength(1);
    });

    it("под пальцем и с ушедшим контейнером наблюдение снимается", () => {
      const list = setup();

      list.settle();
      list.state.isTouching = true;
      list.settle();
      expect(list.tracked.at(-1)).toBeUndefined();

      list.state.isTouching = false;
      list.settle();
      expect(list.tracked.at(-1)?.key).toBe("k0");

      // Данные сменились целиком: в контейнере уже другая строка.
      list.setItems(["x0", "x1"]);
      ["x0", "x1"].forEach(key => list.metrics.setMeasuredSize(key, ROW));
      list.bind(["x0", "x1"]);
      list.settle(0);
      expect(list.tracked.at(-1)).toBeUndefined();
    });

    it("новые данные — новое движение только для ленты у конца", () => {
      const list = setup();

      list.settle();
      list.probe.onDataChange();
      expect(list.tracked.at(-1)?.epoch).toBe(0);

      list.state.isFollowingEnd = true;
      list.settle();
      list.probe.onDataChange();
      expect(list.tracked.at(-1)?.epoch).toBe(1);
    });

    it("просьба приложения перейти — новое движение всегда", () => {
      const list = setup();

      list.settle();
      list.probe.onCommand();

      expect(list.tracked.at(-1)).toMatchObject({ epoch: 1, key: "k0" });
    });

    it("выключенный замер забывает всё, включая отложенный выбор", () => {
      const list = setup();

      list.settle(0);
      list.probe.setListener(undefined);
      jest.advanceTimersByTime(1000);

      expect(list.tracked).toEqual([]);
    });
  });

  it("узел строки забывается вместе с ней, а новый на том же месте — нет", () => {
    const list = setup();
    const first = node();
    const second = node();
    const removeFirst = list.probe.addNode(0, first);

    list.probe.onJump("k0", { getPlace: () => 0, isRiding: () => false });

    const [jump] = list.jumps;

    expect(jump!.getNode()).toBe(first);

    const removeSecond = list.probe.addNode(0, second);

    removeFirst();
    expect(jump!.getNode()).toBe(second);
    removeSecond();
    expect(jump!.getNode()).toBeUndefined();
  });
});
