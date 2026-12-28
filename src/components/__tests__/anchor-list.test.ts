/*
 * Проверяются связи: кому компонент отдаёт команды скролла и что узнаёт ядро.
 * Нативный слой и Reanimated подменены — само движение проверяют тесты хуков.
 */

import type { FC } from "react";
import { act, createElement } from "react";
import type { SharedValue } from "react-native-reanimated";
import TestRenderer from "react-test-renderer";

import type { IScrollAdapter } from "../../core";
import { ListRuntime } from "../../core";
import { useListStickyScroll } from "../../model";
import type { IAnchorListProps } from "../../types";

const mockPlatform = { OS: "ios" };
const mockNative = {
  measureLayout: jest.fn(),
  scrollTo: jest.fn(),
  scrollToEnd: jest.fn(),
};
const mockGlide = {
  hold: jest.fn(),
  isBusy: jest.fn(() => false),
  isGliding: { value: false },
  jump: jest.fn(),
  start: jest.fn(),
};
const mockInset = {
  alignMotion: { value: { inset: 0, motion: 0 } },
  alignOffset: { value: 0 },
  spacer: { value: 0 },
};
const mockUseScrollGlide = jest.fn((_: Record<string, unknown>) => mockGlide);
const mockUseScreenProbe = jest.fn((_: Record<string, unknown>) => ({}));
const mockUseNativeMount = jest.fn();
const mockUseInsetEnd = jest.fn((_: Record<string, unknown>) => mockInset);

jest.mock("react-native", () => ({
  I18nManager: { isRTL: false },
  PixelRatio: { get: () => 3 },
  Platform: mockPlatform,
  StyleSheet: {
    absoluteFill: {},
    create: <T>(styles: T) => styles,
    flatten: (style: unknown) => style,
  },
  View: "View",
}));
jest.mock("react-native-reanimated", () => {
  const { useState } = jest.requireActual<typeof import("react")>("react");
  const useShared = (value: unknown) => useState(() => ({ value }))[0];

  return {
    __esModule: true,
    default: { ScrollView: "ScrollView", View: "Animated.View" },
    makeMutable: (value: unknown) => ({ value }),
    useAnimatedProps: () => ({}),
    useAnimatedReaction: () => undefined,
    useAnimatedRef: () => useState(() => ({ current: mockNative }))[0],
    useAnimatedScrollHandler: () => () => undefined,
    useAnimatedStyle: (style: () => unknown) => style(),
    useDerivedValue: (compute: () => unknown) => ({
      get value() {
        return compute();
      },
    }),
    useSharedValue: useShared,
  };
});
jest.mock("react-native-worklets", () => ({ scheduleOnRN: () => undefined }));
jest.mock("../../hooks/useScrollGlide", () => ({
  useScrollGlide: (options: Record<string, unknown>) =>
    mockUseScrollGlide(options),
}));
jest.mock("../../hooks/useScreenProbe", () => ({
  useScreenProbe: (options: Record<string, unknown>) =>
    mockUseScreenProbe(options),
}));
jest.mock("../../hooks/useNativeMount", () => ({
  useNativeMount: (...args: unknown[]) => mockUseNativeMount(...args),
}));
jest.mock("../../hooks/useInsetEnd", () => ({
  useInsetEnd: (options: Record<string, unknown>) => mockUseInsetEnd(options),
}));

// Импорт после моков: модуль тянет нативные узлы на верхнем уровне.
const { AnchorList } =
  require("../AnchorList") as typeof import("../AnchorList");

const ROWS = ["a", "b", "c"];
const ROW = 100;
const VIEWPORT = 800;

/** Внутренности ядра, по которым видно, что ему передал компонент. */
interface IRuntimeInternals {
  clampsEachCommit: boolean;
  store: {
    peek: (name: string) => unknown;
    set: (name: string, value: unknown) => void;
  };
}

const render = (props: Partial<IAnchorListProps<string>> = {}) => {
  let adapter!: IScrollAdapter;
  const runtimes: ListRuntime<string>[] = [];
  let alignOnLayout: unknown;

  const setAdapter = jest
    .spyOn(ListRuntime.prototype, "setAdapter")
    .mockImplementation(function (this: ListRuntime<string>, next) {
      if (next === undefined) return;

      adapter = next;
      runtimes.push(this);
      // Нативная раскладка приходит раньше адаптера: ядро ещё не может спросить
      // отступ у UI-потока.
      this.setScrollLength(VIEWPORT);
      alignOnLayout = (this as unknown as IRuntimeInternals).store.peek(
        "alignSize",
      );
    });

  act(() => {
    TestRenderer.create(
      createElement(AnchorList as FC<IAnchorListProps<string>>, {
        data: ROWS,
        estimatedItemSize: ROW,
        getFixedItemSize: () => ROW,
        keyExtractor: (row: string) => row,
        renderItem: () => null,
        ...props,
      }),
      { createNodeMock: () => mockNative },
    );
  });
  setAdapter.mockRestore();

  return {
    adapter,
    alignOnLayout,
    internals: runtimes[0] as unknown as IRuntimeInternals,
  };
};

const shared = <T>(value: T) => ({ value }) as SharedValue<T>;

describe("AnchorList", () => {
  beforeAll(() => {
    Object.assign(globalThis, {
      __DEV__: false,
      IS_REACT_ACT_ENVIRONMENT: true,
    });

    const { error } = console;

    jest.spyOn(console, "error").mockImplementation((...args) => {
      if (String(args[0]).includes("react-test-renderer is deprecated")) return;

      error(...args);
    });
  });

  beforeEach(() => {
    jest.useFakeTimers();
    jest.clearAllMocks();
    mockPlatform.OS = "ios";
    mockInset.alignMotion.value = { inset: 0, motion: 0 };
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  describe("команды скролла", () => {
    it("анимированный ход к концу ведёт список, а не нативный слой", () => {
      // Нативная анимация брала конец один раз, а поле ввода в это время
      // схлопывалось: новое сообщение оставалось под панелью.
      const { adapter } = render();

      adapter.scrollToEnd(true);

      expect(mockGlide.start).toHaveBeenCalledWith();
      expect(mockNative.scrollToEnd).not.toHaveBeenCalled();
    });

    it("анимированный переход к строке — тоже", () => {
      const { adapter } = render();

      adapter.scrollToOffset(700, true);

      expect(mockGlide.start).toHaveBeenCalledWith(700);
      expect(mockNative.scrollTo).not.toHaveBeenCalled();
    });

    it("мгновенный переход к строке делает нативный слой, а место держит ход", () => {
      const { adapter } = render();

      adapter.scrollToOffset(700, false);

      expect(mockNative.scrollTo).toHaveBeenCalledWith({
        animated: false,
        y: 700,
      });
      expect(mockGlide.jump).toHaveBeenCalledWith(700);
      expect(mockGlide.start).not.toHaveBeenCalled();
    });

    it("мгновенный переход к концу — тоже", () => {
      const { adapter } = render();

      adapter.scrollToEnd(false);

      expect(mockNative.scrollToEnd).toHaveBeenCalledWith({ animated: false });
      expect(mockGlide.jump).toHaveBeenCalledWith();
    });

    it("горизонтальный список прыгает по X", () => {
      const { adapter } = render({ horizontal: true });

      adapter.scrollToOffset(700, false);

      expect(mockNative.scrollTo).toHaveBeenCalledWith({
        animated: false,
        x: 700,
      });
    });

    it("ядро знает, что ход идёт, и может попросить его подождать", () => {
      const { adapter } = render();

      mockGlide.isBusy.mockReturnValueOnce(true);
      expect(adapter.isGliding?.()).toBe(true);
      expect(adapter.isGliding?.()).toBe(false);

      adapter.holdEnd?.();
      expect(mockGlide.hold).toHaveBeenCalled();
    });

    it("отступ уступает ходу: признак у них один", () => {
      render();

      expect(mockUseInsetEnd.mock.calls.at(-1)![0].isGliding).toBe(
        mockGlide.isGliding,
      );
    });
  });

  it.each([
    ["android", true],
    ["ios", false],
  ])("%s: зажим смещения после каждого коммита — %s", (os, expected) => {
    mockPlatform.OS = os;

    expect(render().internals.clampsEachCommit).toBe(expected);
  });

  it.each([
    ["android", 1 / 3],
    ["ios", 1],
  ])("%s: оценки высот кратны шагу нативного сдвига", (os, step) => {
    // Дробный остаток был виден: вставка сверху сдвигала ленту на пиксель.
    mockPlatform.OS = os;

    const { internals } = render({
      data: ["a", "b"],
      estimatedItemSize: 70.4,
      getFixedItemSize: undefined,
    });
    const total = internals.store.peek("totalSize") as number;

    expect(total / 2).toBeCloseTo(Math.round(70.4 / step) * step, 6);
  });

  it("ход и отступ узнают о собственном сдвиге списка", () => {
    const { internals } = render();
    const { scrollAdjust } = mockUseInsetEnd.mock.calls.at(-1)![0] as {
      scrollAdjust: SharedValue<number>;
    };

    act(() => internals.store.set("scrollAdjust", 260));

    expect(scrollAdjust.value).toBe(260);
    expect(mockUseScrollGlide.mock.calls.at(-1)![0].scrollAdjust).toBe(
      scrollAdjust,
    );
  });

  it("прижатие из раскладки доходит до UI-потока", () => {
    const { internals } = render({ alignItemsAtEnd: true });
    const { alignSize } = mockUseInsetEnd.mock.calls.at(-1)![0] as {
      alignSize: SharedValue<number>;
    };

    act(() => internals.store.set("alignSize", 300));

    expect(alignSize.value).toBe(300);
  });

  it("замер видит вьюпорт списка и пишет в его счёт", () => {
    const { internals } = render();
    const { scrollLength, source } = mockUseScreenProbe.mock.calls.at(
      -1,
    )![0] as { scrollLength: SharedValue<number>; source: unknown };

    act(() => internals.store.set("scrollLength", 640));

    expect(scrollLength.value).toBe(640);
    expect(source).toBe(internals);
  });

  it("ядро ждёт, пока нативный слой увидит узел компенсации", () => {
    // Иначе вставка сразу после открытия не удержалась бы: см. onAnchorCommitted.
    const { internals } = render();
    const [, onCommit, onMount] = mockUseNativeMount.mock.calls.at(-1)! as [
      unknown,
      () => void,
      () => void,
    ];
    const isWaiting = () =>
      !(internals as unknown as { isAnchorMounted: boolean }).isAnchorMounted;

    onCommit();
    expect(isWaiting()).toBe(true);
    onMount();
    expect(isWaiting()).toBe(false);
  });

  describe("короткий чат у конца", () => {
    it("открывается сразу над отступом, а не поднимается к нему", () => {
      mockInset.alignMotion.value = { inset: 40, motion: 0 };

      const { alignOnLayout } = render({
        alignItemsAtEnd: true,
        insetEnd: shared(40),
      });

      expect(alignOnLayout).toBe(VIEWPORT - ROWS.length * ROW - 40);
    });

    it("раскладка учитывает то, что слой уже сдвинут UI-потоком", () => {
      mockInset.alignMotion.value = { inset: 40, motion: -100 };

      const { alignOnLayout } = render({
        alignItemsAtEnd: true,
        insetEnd: shared(40),
      });

      expect(alignOnLayout).toBe(VIEWPORT - ROWS.length * ROW - 40 + 100);
    });

    it("прилипание видит ход слоя за клавиатурой", () => {
      let scroll: SharedValue<number> | undefined;
      const Header = () => {
        scroll = useListStickyScroll();

        return null;
      };

      render({ ListHeaderComponent: createElement(Header) });
      mockInset.alignMotion.value = { inset: 200, motion: -200 };

      expect(scroll!.value).toBe(200);
    });
  });
});
