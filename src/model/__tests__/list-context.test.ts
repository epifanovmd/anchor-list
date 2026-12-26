import type { ReactNode } from "react";
import { act, createElement, memo } from "react";
import type { SharedValue } from "react-native-reanimated";
import TestRenderer from "react-test-renderer";

import type {
  IAnchorListContextValue,
  IAnchorListRuntimeHandle,
} from "../list-context";
import {
  ListContextProvider,
  useListRuntime,
  useListScrollOffset,
  useListSticky,
  useListStore,
} from "../list-context";
import { ListStore } from "../list-store";

const createValue = (): IAnchorListContextValue => ({
  store: new ListStore(),
  runtime: {
    getItemAt: () => undefined,
    getItemKeyAt: () => undefined,
    setItemSize: () => {},
    setContainerItemSize: () => {},
    onItemCommitted: () => {},
    isItemSizeFixed: () => false,
    isItemSizeKnown: () => false,
    getKnownItemSize: () => undefined,
    shouldRecycleItems: () => false,
    getStickyGeometry: () => undefined,
    addRowNode: () => () => undefined,
    onAnchorCommitted: () => undefined,
    onAnchorMounted: () => undefined,
    perf: {
      count: () => undefined,
      enabled: false,
      merge: () => undefined,
      sample: () => undefined,
    },
  } satisfies IAnchorListRuntimeHandle,
  scrollOffset: { value: 0 } as SharedValue<number>,
  layout: {
    scrollLength: { value: 0 } as SharedValue<number>,
    contentOrigin: { value: 0 } as SharedValue<number>,
    insetEnd: undefined,
    alignOffset: { value: 0 } as SharedValue<number>,
  },
  horizontal: false,
  stickyScroll: { value: 0 } as SharedValue<number>,
  expectedShift: { value: { from: -1, delta: 0 } } as SharedValue<{
    from: number;
    delta: number;
  }>,
  stickyPinned: {
    start: { value: -1 } as SharedValue<number>,
    end: { value: -1 } as SharedValue<number>,
    startVisible: { value: false } as SharedValue<boolean>,
    endVisible: { value: false } as SharedValue<boolean>,
    startMotion: { value: { shift: 0, hidden: 0 } } as SharedValue<{
      shift: number;
      hidden: number;
    }>,
    endMotion: { value: { shift: 0, hidden: 0 } } as SharedValue<{
      shift: number;
      hidden: number;
    }>,
  },
  sticky: [{ edge: "start", indices: [0] }],
});

/** Рендерит хук и отдаёт то, что он вернул. */
const renderHook = <T>(
  useHook: () => T,
  value?: IAnchorListContextValue,
): T => {
  let result!: T;

  const Probe = () => {
    result = useHook();

    return null;
  };

  const tree: ReactNode = value
    ? createElement(ListContextProvider, { value }, createElement(Probe))
    : createElement(Probe);

  act(() => {
    TestRenderer.create(tree);
  });

  return result;
};

/** Флаг, по которому React считает окружение тестовым. */
interface IActEnvironment {
  IS_REACT_ACT_ENVIRONMENT?: boolean;
}

/** Рендерер предупреждает о своей устарелости — в выводе это лишний шум. */
const silenceRendererNotice = () => {
  const error = console.error;

  jest.spyOn(console, "error").mockImplementation((...args) => {
    if (String(args[0]).includes("react-test-renderer is deprecated")) return;

    error(...args);
  });
};

describe("контекст списка", () => {
  beforeAll(() => {
    (globalThis as IActEnvironment).IS_REACT_ACT_ENVIRONMENT = true;
    silenceRendererNotice();
  });

  it("отдаёт стор дереву списка", () => {
    const value = createValue();

    expect(renderHook(useListStore, value)).toBe(value.store);
  });

  it("отдаёт расчётное ядро", () => {
    const value = createValue();

    expect(renderHook(useListRuntime, value)).toBe(value.runtime);
  });

  it("отдаёт смещение скролла на UI-потоке", () => {
    const value = createValue();

    expect(renderHook(useListScrollOffset, value)).toBe(value.scrollOffset);
  });

  it("отдаёт наборы прилипающих элементов", () => {
    const value = createValue();

    expect(renderHook(useListSticky, value)).toBe(value.sticky);
  });

  it("сообщает об отрисовке вне списка", () => {
    // React печатает разбор упавшего рендера — сам он тесту не интересен.
    const error = jest.spyOn(console, "error").mockImplementation(() => {});

    expect(() => renderHook(useListStore)).toThrow(
      "useListContext: компонент отрисован вне списка",
    );

    error.mockRestore();
    silenceRendererNotice();
  });
});

describe("ListContextProvider — смена наборов прилипания", () => {
  it("правка одной строки чата не перерисовывает остальные ячейки", () => {
    // Индексы дней приложение считает из данных, и с каждым сообщением набор
    // приходит новым объектом. Строкам он не нужен.
    const value = createValue();
    const renders = { row: 0, sticky: 0 };
    // Элементы созданы один раз: перерисовать их может только контекст.
    const createProbe = (name: keyof typeof renders, useHook: () => unknown) =>
      createElement(
        // eslint-disable-next-line react/no-multi-comp -- проба, а не компонент
        memo(() => {
          useHook();
          renders[name]++;

          return null;
        }),
      );
    const row = createProbe("row", useListRuntime);
    const sticky = createProbe("sticky", useListSticky);
    const tree = (next: IAnchorListContextValue) =>
      createElement(ListContextProvider, { value: next }, row, sticky);
    let renderer!: TestRenderer.ReactTestRenderer;

    act(() => {
      renderer = TestRenderer.create(tree(value));
    });
    act(() => {
      renderer.update(
        tree({ ...value, sticky: [{ edge: "start", indices: [0, 5] }] }),
      );
    });

    expect(renders).toEqual({ row: 1, sticky: 2 });
  });
});
