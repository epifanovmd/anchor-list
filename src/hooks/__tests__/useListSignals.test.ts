import { act, createElement, useState } from "react";
import type { SharedValue } from "react-native-reanimated";
import TestRenderer from "react-test-renderer";

import { isPinnedAtEdge } from "../../core";
import type { IAnchorListContextValue } from "../../model";
import { ListContextProvider, ListStore } from "../../model";

jest.mock("react-native-reanimated", () => {
  const { useState: useKept } =
    jest.requireActual<typeof import("react")>("react");

  return {
    makeMutable: (value: unknown) => ({ value }),
    useSharedValue: (value: unknown) => useKept(() => ({ value }))[0],
  };
});

import { useBlankProbe } from "../useBlankProbe";
import { useListSignal, useListSignals } from "../useListSignals";
import { useStickyOrigin } from "../useStickyOrigin";

const createValue = (store: ListStore): IAnchorListContextValue => ({
  store,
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
  },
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
  sticky: [],
});

/** Рендерит хук внутри списка и запоминает всё, что он вернул. */
const renderSignals = <T>(store: ListStore, useHook: () => T) => {
  const renders: T[] = [];
  let rerender = () => {};

  // Своё состояние — чтобы вызвать перерисовку, не трогая ни стор, ни контекст.
  const Probe = () => {
    const [, setTick] = useState(0);

    rerender = () => setTick(tick => tick + 1);
    renders.push(useHook());

    return null;
  };

  let renderer!: TestRenderer.ReactTestRenderer;

  act(() => {
    renderer = TestRenderer.create(
      createElement(
        ListContextProvider,
        { value: createValue(store) },
        createElement(Probe),
      ),
    );
  });

  return { renders, renderer, rerender: () => act(() => rerender()) };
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

describe("useListSignals", () => {
  beforeAll(() => {
    (globalThis as IActEnvironment).IS_REACT_ACT_ENVIRONMENT = true;
    silenceRendererNotice();
  });

  it("отдаёт текущие значения сигналов", () => {
    const store = new ListStore();

    store.set("containerPosition0", 300);
    store.set("containerItemKey0", "k3");

    const { renders } = renderSignals(store, () =>
      useListSignals(["containerPosition0", "containerItemKey0"] as const),
    );

    expect(renders.at(-1)).toEqual([300, "k3"]);
  });

  it("отдаёт undefined у сигнала без значения", () => {
    const store = new ListStore();

    const { renders } = renderSignals(store, () =>
      useListSignals(["containerPosition7"] as const),
    );

    expect(renders.at(-1)).toEqual([undefined]);
  });

  it("перерисовывает подписчика при изменении сигнала", () => {
    const store = new ListStore();
    const { renders } = renderSignals(store, () =>
      useListSignals(["containerPosition0"] as const),
    );

    act(() => {
      store.set("containerPosition0", 500);
    });

    expect(renders.at(-1)).toEqual([500]);
  });

  it("не перерисовывает подписчика из-за чужого сигнала", () => {
    const store = new ListStore();
    const { renders } = renderSignals(store, () =>
      useListSignals(["containerPosition0"] as const),
    );
    const count = renders.length;

    act(() => {
      store.set("containerPosition1", 500);
    });

    // Смещение одной строки не должно перерисовывать остальные.
    expect(renders.length).toBe(count);
  });

  it("сохраняет ссылку на снимок, пока значения те же", () => {
    const store = new ListStore();

    store.set("containerPosition0", 300);

    const { renders, rerender } = renderSignals(store, () =>
      useListSignals(["containerPosition0"] as const),
    );

    rerender();

    // useSyncExternalStore сравнивает снимки по ссылке: новый массив на каждом
    // чтении зациклил бы рендер.
    expect(renders).toHaveLength(2);
    expect(renders[1]).toBe(renders[0]);
  });

  it("отписывается при размонтировании", () => {
    const store = new ListStore();
    const { renders, renderer } = renderSignals(store, () =>
      useListSignals(["containerPosition0"] as const),
    );
    const count = renders.length;

    act(() => {
      renderer.unmount();
    });

    act(() => {
      store.set("containerPosition0", 900);
    });

    expect(renders.length).toBe(count);
  });
});

describe("useListSignal", () => {
  beforeAll(() => {
    (globalThis as IActEnvironment).IS_REACT_ACT_ENVIRONMENT = true;
  });

  it("подписывается на один сигнал", () => {
    const store = new ListStore();

    store.set("totalSize", 1200);

    const { renders } = renderSignals(store, () => useListSignal("totalSize"));

    expect(renders.at(-1)).toBe(1200);

    act(() => {
      store.set("totalSize", 1500);
    });

    expect(renders.at(-1)).toBe(1500);
  });
});

describe("useStickyOrigin", () => {
  it("короткий чат после удаления: едущая дата не ушла за верхнюю кромку", () => {
    // Слой опустился на 78, а дата пока нарисована на прежнем месте — сдвиг
    // −78. Без прижатия она на 0,2 с улетала к кромке.
    const store = new ListStore();
    const { renders } = renderSignals(store, useStickyOrigin);
    const isPinned = (contentOrigin: number) =>
      isPinnedAtEdge({
        edge: "start",
        position: -78,
        size: 24,
        scrollLength: 600,
        scroll: 50,
        contentOrigin,
        edgeOffset: 0,
        limit: undefined,
        stickySize: 24,
      });

    act(() =>
      store.batch(() => {
        store.set("contentOrigin", 50);
        store.set("alignSize", 300);
      }),
    );

    expect(renders.at(-1)).toBe(350);
    expect(isPinned(renders.at(-1)!)).toBe(false);
    expect(isPinned(50)).toBe(true);
  });
});

describe("useBlankProbe", () => {
  it("кадры копятся на UI-потоке, а в отчёт уходят раз в окно", () => {
    const { listPerf } =
      jest.requireActual<typeof import("../../perf")>("../../perf");
    let collect: () => void = () => undefined;
    const remove = jest.fn();
    const addCollector = jest
      .spyOn(listPerf, "addCollector")
      .mockImplementation(next => {
        collect = next;

        return remove;
      });
    const count = jest.spyOn(listPerf, "count").mockReturnValue();
    const merge = jest.spyOn(listPerf, "merge").mockReturnValue();
    const source = { setCoverageListener: jest.fn() };
    const store = new ListStore();
    const { renders, renderer } = renderSignals(store, () =>
      useBlankProbe(source),
    );
    const { coverage, counted } = renders[0]!;
    const painted = { segments: [0, 900], start: 0, end: 900 };

    source.setCoverageListener.mock.calls[0]![0](painted);
    expect(coverage.value).toBe(painted);

    collect();
    expect(count).not.toHaveBeenCalled();
    counted.value = { frames: 9, blankFrames: 2, sumPx: 70, maxPx: 50 };
    collect();
    expect(count).toHaveBeenCalledWith("paintFrames", 9);
    expect(count).toHaveBeenCalledWith("paintBlankFrames", 2);
    expect(merge).toHaveBeenCalledWith("paintBlankPx", 2, 70, 50);
    expect(counted.value.frames).toBe(0);

    act(() => renderer.unmount());
    expect(source.setCoverageListener).toHaveBeenLastCalledWith(undefined);
    expect(remove).toHaveBeenCalled();
    [addCollector, count, merge].forEach(spy => spy.mockRestore());
  });
});
