/*
 * Reanimated подменён: кадры UI-потока двигает тест, место строки — тоже он.
 * Проверяется, что проба увидела и что из этого попало в отчёт.
 */

import { act, createElement } from "react";
import type { SharedValue } from "react-native-reanimated";
import TestRenderer from "react-test-renderer";

import type { IScreenProbeListener, ITrackedRow } from "../../core";
import type { IScreenNode } from "../../perf";
import type { IScreenProbeHookOptions } from "../useScreenProbe";

const FRAME = 16;

const mockFrame: { check?: () => void; isActive: boolean } = {
  isActive: false,
};
const mockUi: ((now: number) => void)[] = [];
const mockMeasure = jest.fn();
/** Кадр, пришедший между узлом и строкой. */
const mockOnRowRef: { current?: () => void } = {};

jest.mock("react-native-reanimated", () => {
  const { useState } = jest.requireActual<typeof import("react")>("react");

  return {
    __esModule: true,
    default: {},
    makeMutable: (value: unknown) => ({ value }),
    measure: (ref: unknown) => mockMeasure(ref),
    runOnUI: (worklet: unknown) => worklet,
    useAnimatedRef: () =>
      useState(() => {
        const ref = Object.assign(
          (node: unknown) => {
            ref.current = node;
            mockOnRowRef.current?.();
          },
          { current: undefined as unknown },
        );

        return ref;
      })[0],
    useFrameCallback: (check: () => void) => {
      mockFrame.check = check;

      return useState(() => ({
        setActive: (isActive: boolean) => {
          mockFrame.isActive = isActive;
        },
      }))[0];
    },
    useSharedValue: (value: unknown) => useState(() => ({ value }))[0],
  };
});
jest.mock("react-native-worklets", () => ({
  scheduleOnRN: (report: (...args: unknown[]) => void, ...args: unknown[]) =>
    report(...args),
}));

// Импорт после мока: модуль тянет Reanimated на верхнем уровне.
const { useScreenProbe } =
  require("../useScreenProbe") as typeof import("../useScreenProbe");
const { listPerf } = require("../../perf") as typeof import("../../perf");

const shared = <T>(value: T) => ({ value }) as SharedValue<T>;

const ROW: ITrackedRow = {
  epoch: 0,
  id: 0,
  isHeld: true,
  key: "a",
};

const setup = ({ horizontal = false } = {}) => {
  const perf = {
    count: jest.fn(),
    enabled: true,
    merge: jest.fn(),
    sample: jest.fn(),
  };
  let listener: IScreenProbeListener | undefined;
  const screen = {
    setListener: jest.fn((next: IScreenProbeListener | undefined) => {
      listener = next;
    }),
  };
  const scrollRef = { current: {} };
  const values = {
    insetEnd: shared(0),
    isDragging: shared(false),
    isGliding: shared(false),
    isMomentum: shared(false),
    expectedShift: shared({ delta: 0, from: -1 }),
    scrollLength: shared(500),
    scrollOffset: shared(0),
  };
  const contentRef = { current: {} };
  const box = { place: 200, size: 80 };
  const node = {} as IScreenNode;
  const place = (start: number, size: number) =>
    horizontal
      ? { height: 9, pageX: start, pageY: 7, width: size, x: 0, y: 0 }
      : { height: size, pageX: 7, pageY: start, width: 9, x: 0, y: 0 };

  mockMeasure.mockImplementation((ref: { current: unknown }) => {
    // Дерево React Native о нынешнем смещении не знает: в нём лента на нуле.
    if (ref === contentRef) return place(100, 0);

    return ref.current === node
      ? place(100 + box.place + values.scrollOffset.value, box.size)
      : null;
  });

  const Probe = () => {
    useScreenProbe({
      ...values,
      horizontal,
      contentRef,
      scrollRef,
      source: { perf, screen },
    } as unknown as IScreenProbeHookOptions);

    return null;
  };
  let renderer!: TestRenderer.ReactTestRenderer;

  act(() => {
    renderer = TestRenderer.create(createElement(Probe));
  });

  /** Раскладка дошла до экрана. */
  const commit = () =>
    listener!.onCoverage({ end: 5000, segments: [0, 5000], start: 0 });
  const frame = () => {
    jest.advanceTimersByTime(FRAME);
    if (mockFrame.isActive) mockFrame.check?.();
  };

  return {
    ...values,
    box,
    commit,
    frame,
    listener: () => listener!,
    node,
    perf,
    screen,
    unmount: () => act(() => renderer.unmount()),
    /** Провести строку по местам и дать ей встать. */
    move: (places: number[]) => {
      for (const next of places) {
        box.place = next;
        commit();
        frame();
      }
      for (let i = 0; i < 12; i++) frame();
    },
    samples: () => perf.sample.mock.calls as [string, number][],
  };
};

describe("useScreenProbe", () => {
  beforeEach(() => {
    jest.useFakeTimers();
    jest.spyOn(console, "log").mockReturnValue();
    globalThis.requestAnimationFrame = (callback: FrameRequestCallback) => {
      mockUi.push(callback);

      return mockUi.length;
    };
    globalThis.cancelAnimationFrame = () => undefined;
  });

  afterEach(() => {
    listPerf.stop();
    mockUi.length = 0;
    jest.restoreAllMocks();
    jest.useRealTimers();
  });

  it("без замера обход кадров стоит, а ядро молчит", () => {
    const list = setup();

    expect(mockFrame.isActive).toBe(false);
    expect(list.listener()).toBeUndefined();

    act(() => listPerf.start("чат"));
    expect(mockFrame.isActive).toBe(true);
    expect(list.listener()).toBeDefined();

    act(() => listPerf.stop());
    expect(mockFrame.isActive).toBe(false);
    expect(list.listener()).toBeUndefined();
    list.unmount();
  });

  it("размонтированный посреди замера список за собой убирает", () => {
    const list = setup();

    act(() => listPerf.start("чат"));
    list.unmount();

    expect(mockFrame.isActive).toBe(false);
    expect(list.listener()).toBeUndefined();
  });

  describe("идёт замер", () => {
    const start = (options?: Parameters<typeof setup>[0]) => {
      const list = setup(options);

      act(() => listPerf.start("чат"));

      return list;
    };

    it("путь данных кончается кадром, который их показал", () => {
      const list = start();
      const now = Date.now();

      list.listener().onPaint({ changedAt: now - 20, openedAt: now - 90 });
      // Следующий коммит до кадра отметку не стирает.
      list.listener().onCoverage({ end: 900, segments: [0, 900], start: 0 });
      list.frame();
      list.frame();

      expect(list.samples()).toEqual([
        ["openMs", 90 + FRAME],
        ["dataPaintMs", 20 + FRAME],
      ]);
      expect(list.perf.count).toHaveBeenCalledWith("dataPaint");
      list.unmount();
    });

    it("пустоты — по кадрам, над клавиатурой, раз в окно", () => {
      const list = start();

      // Нарисовано 0–900; видно 400 точек над клавиатурой.
      list.listener().onCoverage({ end: 5000, segments: [0, 900], start: 0 });
      list.insetEnd.value = 100;
      list.scrollOffset.value = 500;
      list.frame();
      list.scrollOffset.value = 700;
      list.frame();
      list.frame();
      jest.advanceTimersByTime(1000);

      expect(list.perf.count.mock.calls).toEqual([
        ["paintFrames", 3],
        ["paintBlankFrames", 2],
      ]);
      expect(list.perf.merge).toHaveBeenCalledWith("paintBlankPx", 2, 400, 200);
      list.unmount();
    });

    it.each([
      ["вертикальный", false],
      ["горизонтальный", true],
    ])("%s: строка дёрнулась на кадр — рывок", (_, horizontal) => {
      const list = start({ horizontal });

      list.listener().onTrack(ROW, list.node);
      list.move([200, 228, 200]);

      expect(list.samples()).toEqual([["rowJerkPx", 28]]);
      expect(list.perf.count).toHaveBeenCalledWith("rowJerk");
      list.unmount();
    });

    it("сдвиг в пути: раскладка уже новая, а смещение нативный слой ещё не тронул", () => {
      // Кадр попадает между коммитом и его монтированием. На экране в это время
      // ещё прежнее, и на записи строка стоит.
      const list = start();
      const { scrollOffset } = list;

      scrollOffset.value = 128;
      list.listener().onTrack(ROW, list.node);
      list.frame();

      list.expectedShift.value = { delta: -128, from: 128 };
      // Место строки в контенте уже на 128 точек ближе к началу.
      list.box.place = 200 - 128;
      list.commit();
      list.frame();
      scrollOffset.value = 0;
      list.box.place = 200;
      list.move([200]);

      expect(list.samples()).toEqual([]);
      list.unmount();
    });

    it("раскладка посреди долгой задачи: до её конца на экране прежнее", () => {
      // Страница вставляется дольше кадра. Строка по раскладке уже уехала, а
      // ядро о коммите ещё не сказало.
      const list = start();

      list.listener().onTrack(ROW, list.node);
      list.move([200]);
      list.box.place = 72;
      list.frame();
      list.frame();
      list.move([200]);

      expect(list.samples()).toEqual([]);
      list.unmount();
    });

    it("сдвиг, который нативный слой потерял, на экране остаётся сдвигом", () => {
      const list = start();

      list.listener().onTrack(ROW, list.node);
      list.frame();
      list.expectedShift.value = { delta: 128, from: 0 };
      list.box.place = 200 + 128;
      list.commit();
      list.frame();
      // Ждать перестали: смещение так и не сменилось.
      list.expectedShift.value = { delta: 0, from: -1 };
      list.move([328]);

      expect(list.samples()).toEqual([["rowDriftPx", 128]]);
      list.unmount();
    });

    it("строка уехала и осталась — сдвиг", () => {
      const list = start();

      list.listener().onTrack(ROW, list.node);
      list.move([200, 230]);

      expect(list.samples()).toEqual([["rowDriftPx", 30]]);
      list.unmount();
    });

    it("высота строки ни при чём: растущая открывается плавно, а меряется целиком", () => {
      const list = start();

      list.listener().onTrack({ ...ROW, isHeld: false }, list.node);
      list.frame();
      list.box.size = 120;
      list.frame();
      list.move([190, 180, 160]);

      expect(list.samples()).toEqual([]);
      list.unmount();
    });

    it.each([
      ["под пальцем", "isDragging"],
      ["на инерции", "isMomentum"],
    ] as const)("%s строку везёт пользователь", (_, name) => {
      const list = start();

      list.listener().onTrack(ROW, list.node);
      list.frame();
      list[name].value = true;
      list.move([100, 300]);
      list[name].value = false;
      list.move([300]);

      expect(list.samples()).toEqual([]);
      list.unmount();
    });

    it("ход ленты к цели сдвигом не считается, а отскок на нём — рывок", () => {
      const list = start();

      list.listener().onTrack(ROW, list.node);
      list.frame();
      list.isGliding.value = true;
      list.move([150, 170, 90]);

      expect(list.samples()).toEqual([["rowJerkPx", 20]]);
      list.unmount();
    });

    it("увезённую переходом за экран не считает: в контейнере уже другая", () => {
      const list = start();

      list.listener().onTrack(ROW, list.node);
      list.frame();
      list.isGliding.value = true;
      list.move([-300, 900, 200]);

      expect(list.samples()).toEqual([]);
      list.unmount();
    });

    it("улетевшая сама — сдвиг, даже за экран", () => {
      const list = start();

      list.listener().onTrack(ROW, list.node);
      list.move([200, -300]);

      expect(list.samples()).toEqual([["rowDriftPx", 500]]);
      list.unmount();
    });

    it("новая строка в другом узле начинает с чистого места", () => {
      const list = start();
      const other = {} as IScreenNode;

      list.listener().onTrack(ROW, list.node);
      list.frame();
      list.listener().onTrack({ ...ROW, key: "b" }, other);
      list.frame();
      list.box.place = 400;
      list.listener().onTrack({ ...ROW, key: "b" }, list.node);
      list.move([400]);

      expect(list.samples()).toEqual([]);
      list.unmount();
    });
  });

  it("новый узел не виден на месте прежней строки, пока та ещё под наблюдением", () => {
    // Узел и строка уходят на UI-поток двумя сообщениями, и кадр бывает между.
    const list = setup();

    act(() => listPerf.start("чат"));
    list.listener().onTrack(ROW, {} as IScreenNode);
    list.frame();
    mockMeasure.mockClear();
    mockOnRowRef.current = list.frame;
    list.listener().onTrack({ ...ROW, key: "b" }, list.node);
    mockOnRowRef.current = undefined;

    expect(mockMeasure).not.toHaveBeenCalled();
    list.unmount();
  });

  it("кадры UI-потока считаются одним обходом, пока идёт замер", () => {
    const reports: number[] = [];
    const list = setup();
    const runUi = (count: number, from: number) => {
      for (let i = 0; i < count; i++) {
        mockUi.splice(0).forEach(tick => tick(from + i * 10));
      }
    };

    listPerf.setSink(({ uiFrames }) => reports.push(uiFrames!.frames));
    act(() => listPerf.start("чат"));
    // Перезапуск не оставляет прежнего обхода: кадры считались бы дважды.
    act(() => listPerf.start("чат"));
    reports.length = 0;
    runUi(21, 0);
    listPerf.count("renderItem");
    jest.advanceTimersByTime(1000);

    expect(reports).toEqual([20]);

    act(() => listPerf.stop());
    runUi(3, 1000);
    expect(mockUi).toHaveLength(0);
    listPerf.setSink();
    list.unmount();
  });
});
