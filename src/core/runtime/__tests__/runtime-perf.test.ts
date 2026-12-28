import { ListStore } from "../../../model";
import type { IListPerfReport, IPaintMarks } from "../../../perf";
import { listPerf } from "../../../perf";
import { ListRuntime } from "../list-runtime";
import type { IAnchorListRuntimeProps } from "../runtime-props";
import type { IScreenJump, ITrackedRow } from "../screen-probe";

const ROW = 100;
const VIEWPORT = 500;
const INSET = 200;

const rows = (count: number, prefix = "k") =>
  Array.from({ length: count }, (_, index) => `${prefix}${index}`);

const createProps = (
  data: string[],
  overrides: Partial<IAnchorListRuntimeProps<string>> = {},
): IAnchorListRuntimeProps<string> => ({
  data,
  drawDistance: 0,
  endReachedThreshold: 0.5,
  estimatedItemSize: ROW,
  gap: 0,
  getFixedItemSize: () => ROW,
  keyExtractor: item => item,
  maintainScrollAtEnd: true,
  maintainScrollAtEndAnimated: false,
  maintainScrollAtEndGrowth: "hold",
  maintainScrollAtEndThreshold: 0.1,
  maintainVisibleContentPositionData: true,
  maintainVisibleContentPositionSize: true,
  startReachedThreshold: 0.5,
  ...overrides,
});

const setup = (overrides?: Partial<IAnchorListRuntimeProps<string>>) => {
  const props = createProps(rows(40), overrides);
  const runtime = new ListRuntime<string>(new ListStore(), props);
  const jumps: IScreenJump[] = [];
  const paints: IPaintMarks[] = [];
  const tracked: (ITrackedRow | undefined)[] = [];

  runtime.screen.setListener({
    onCoverage: () => undefined,
    onJump: jump => jumps.push(jump),
    onPaint: marks => paints.push(marks),
    onTrack: row => tracked.push(row),
  });
  runtime.setAlignReader(() => ({ inset: INSET, motion: 0 }));
  runtime.setAdapter({
    getOffset: () => runtime.getScroll(),
    scrollToEnd: jest.fn(),
    scrollToOffset: jest.fn(),
  });
  runtime.setScrollLength(VIEWPORT);
  runtime.setContentSize(40 * ROW + INSET);
  jest.advanceTimersByTime(500);

  return { jumps, paints, props, runtime, tracked };
};

describe("ListRuntime — замер", () => {
  beforeEach(() => {
    jest.useFakeTimers();
    globalThis.requestAnimationFrame = (callback: FrameRequestCallback) =>
      setTimeout(() => callback(0), 16) as unknown as number;
    globalThis.cancelAnimationFrame = id => clearTimeout(id ?? undefined);
    jest.spyOn(console, "log").mockReturnValue();
    listPerf.start("тест");
  });

  afterEach(() => {
    listPerf.stop();
    listPerf.setSink();
    jest.restoreAllMocks();
    jest.useRealTimers();
  });

  it("числа списка уходят под его именем", () => {
    const reports: IListPerfReport[] = [];

    listPerf.setSink(report => reports.push(report));
    setup({ perfLabel: "лента" });
    jest.advanceTimersByTime(1000);

    const [report] = reports;

    expect(report!.lists.map(({ label }) => label)).toEqual(["лента"]);
    // Раздача контейнеров и компенсация — модули ядра — пишут туда же.
    expect(report!.lists[0]!.window.counters).toMatchObject({
      containerNew: expect.any(Number),
      rebind: expect.any(Number),
    });
    expect(report!.lists[0]!.window.counters.containerNew).toBeGreaterThan(0);
    expect(report!.lists[0]!.window.counters.rangeCalc).toBeGreaterThan(0);
  });

  it("открытие и смена данных доходят до экрана", () => {
    const { paints, props, runtime } = setup();

    expect(paints).toEqual([{ openedAt: expect.any(Number) }]);

    const now = Date.now();

    runtime.setProps({ ...props, data: [...props.data, "new"] });
    jest.advanceTimersByTime(100);

    expect(paints.slice(1)).toEqual([{ changedAt: now }]);
  });

  it("с отметкой приложения путь данных считается от неё", () => {
    const { paints, props, runtime } = setup();
    const now = Date.now();

    listPerf.markData();
    jest.advanceTimersByTime(30);
    runtime.setProps({ ...props, data: [...props.data, "new"] });
    jest.advanceTimersByTime(100);

    expect(paints.at(-1)).toEqual({ changedAt: now });
  });

  it("смена остальных пропов — не данные", () => {
    const { paints, props, runtime } = setup();

    runtime.setProps({ ...props, drawDistance: 100 });
    jest.advanceTimersByTime(100);

    expect(paints).toHaveLength(1);
  });

  it("в середине следит за верхней строкой, у конца — за последней видимой", () => {
    const { runtime, tracked } = setup();

    expect(tracked.at(-1)).toMatchObject({ isHeld: true, key: "k0" });

    // Чуть не доезжая: ниже последней видимой есть ещё строка — под клавиатурой.
    runtime.setScroll(40 * ROW + INSET - VIEWPORT - 30);
    jest.advanceTimersByTime(500);
    expect(tracked.at(-1)).toMatchObject({ isHeld: false, key: "k39" });

    runtime.setScroll(40 * ROW - VIEWPORT);
    runtime.setContentSize(40 * ROW);
    jest.advanceTimersByTime(500);

    // Видно 300 точек: k38 и k39 лежат ниже.
    expect(tracked.at(-1)).toMatchObject({
      isHeld: false,
      key: "k37",
    });
  });

  describe("переход", () => {
    it("сообщает, где строке положено встать, — над клавиатурой", () => {
      const { jumps, runtime } = setup();

      runtime.scrollToKey({ key: "k20", viewPosition: 1 });

      expect(jumps).toHaveLength(1);
      expect(jumps[0]!.getPlace()).toBe(VIEWPORT - INSET - ROW);
    });

    it("едет, пока меряются строки по дороге, — до самой команды", () => {
      const { jumps, runtime } = setup();

      runtime.scrollToKey({ animated: true, key: "k30" });
      expect(jumps[0]!.isRiding()).toBe(true);

      jest.advanceTimersByTime(500);
      runtime.setScroll(30 * ROW);
      expect(jumps[0]!.isRiding()).toBe(false);
    });

    it("у края контента дальше границы не ждёт", () => {
      const { jumps, runtime } = setup();

      runtime.scrollToKey({ key: "k39", viewPosition: 0 });
      // Последняя строка к верху не встанет: под ней только отступ.
      expect(jumps[0]!.getPlace()).toBe(VIEWPORT - INSET - ROW);

      runtime.scrollToKey({ key: "k0", viewPosition: 1 });
      expect(jumps[1]!.getPlace()).toBe(0);
    });

    it.each([
      [
        "к строке",
        (runtime: ListRuntime<string>) => runtime.scrollToKey({ key: "k3" }),
      ],
      [
        "к смещению",
        (runtime: ListRuntime<string>) => runtime.scrollToOffset(50),
      ],
      ["к концу", (runtime: ListRuntime<string>) => runtime.scrollToEnd(true)],
    ])("просьба перейти %s начинает новое движение", (_, go) => {
      const { runtime, tracked } = setup();
      const before = tracked.at(-1)!.epoch;

      go(runtime);

      expect(tracked.at(-1)!.epoch).toBeGreaterThan(before);
    });
  });

  it("размонтированный список за строкой больше не следит", () => {
    const { runtime, tracked } = setup();

    runtime.calculateItemsInView();
    jest.runAllTicks();
    tracked.length = 0;
    runtime.dispose();
    jest.advanceTimersByTime(1000);

    expect(tracked).toEqual([]);
  });
});

describe("listPerf.markData", () => {
  beforeEach(() => {
    jest.useFakeTimers();
    jest.spyOn(console, "log").mockReturnValue();
  });

  afterEach(() => {
    listPerf.stop();
    jest.restoreAllMocks();
    jest.useRealTimers();
  });

  it("берётся один раз и остаётся первой из нескольких", () => {
    listPerf.start("тест");

    const now = Date.now();

    listPerf.markData();
    jest.advanceTimersByTime(20);
    listPerf.markData();

    expect(listPerf.takeDataMark()).toBe(now);
    expect(listPerf.takeDataMark()).toBeUndefined();
  });

  it("данные, которых список не увидел, чужого счёта не портят", () => {
    listPerf.start("тест");
    listPerf.markData();
    jest.advanceTimersByTime(6000);

    expect(listPerf.takeDataMark()).toBeUndefined();
  });

  it("без замера отметка не копится", () => {
    listPerf.markData();

    expect(listPerf.takeDataMark()).toBeUndefined();
  });
});
