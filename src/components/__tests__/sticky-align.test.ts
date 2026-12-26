import { act, createElement } from "react";
import type { SharedValue } from "react-native-reanimated";
import TestRenderer from "react-test-renderer";

import type { IResizeMotion } from "../../hooks";
import type { IAnchorListContextValue } from "../../model";
import { ListContextProvider, ListStore } from "../../model";

jest.mock("react-native", () => ({
  StyleSheet: { absoluteFill: {}, create: <T>(styles: T) => styles },
  View: "View",
}));
jest.mock("react-native-reanimated", () => ({
  __esModule: true,
  default: { View: "Animated.View" },
  makeMutable: (value: unknown) => ({ value }),
  useAnimatedReaction: () => undefined,
  useAnimatedStyle: (style: () => unknown) => style(),
  useDerivedValue: (compute: () => unknown) => ({ value: compute() }),
  useSharedValue: (value: unknown) => ({ value }),
}));
jest.mock("react-native-worklets", () => ({ scheduleOnRN: () => undefined }));

const { ListStickyFrame } =
  require("../ListStickyFrame") as typeof import("../ListStickyFrame");
const { ListStickyPin } =
  require("../ListStickyPin") as typeof import("../ListStickyPin");

const shared = <T>(value: T) => ({ value }) as SharedValue<T>;

/** Удалили сообщение: слой опустился на 78, а дата нарисована где стояла. */
const SHIFT = -78;
const DAY = { position: 0, size: 24, limit: undefined };
const CONFIG = { edge: "start" as const, indices: [0] };

const render = (alignSize: number, child: React.ReactElement) => {
  const store = new ListStore();

  store.set("scrollLength", 600);
  store.set("alignSize", alignSize);
  store.set("activeStickyStartIndex", 0);

  const value = {
    store,
    runtime: {
      getItemAt: () => "день",
      getItemKeyAt: () => "d0",
      getStickyGeometry: () => DAY,
    },
    scrollOffset: shared(0),
    stickyScroll: shared(0),
    expectedShift: shared({ from: -1, delta: 0 }),
    layout: {},
    sticky: [CONFIG],
    stickyPinned: {
      start: shared(0),
      end: shared(-1),
      startVisible: shared(true),
      endVisible: shared(false),
      startMotion: shared({ shift: SHIFT, hidden: 0 }),
      endMotion: shared({ shift: 0, hidden: 0 }),
    },
    horizontal: false,
  } as unknown as IAnchorListContextValue;
  let renderer!: TestRenderer.ReactTestRenderer;

  act(() => {
    renderer = TestRenderer.create(
      createElement(ListContextProvider, { value }, child),
    );
  });

  return renderer;
};

/** Итоговый стиль внешнего узла. */
const styleOf = (renderer: TestRenderer.ReactTestRenderer) =>
  Object.assign(
    {},
    ...renderer.root
      .findAll(node => (node.type as unknown) === "Animated.View")[0]!
      .props.style.flat(Infinity),
  ) as { opacity: number };

describe("дата в коротком чате, прижатом к низу", () => {
  beforeAll(() => {
    Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

    const { error } = console;

    jest.spyOn(console, "error").mockImplementation((...args) => {
      if (String(args[0]).includes("react-test-renderer is deprecated")) return;

      error(...args);
    });
  });

  // Прилипание видело только сдвиг −78 и считало дату ушедшей за верх: она
  // улетала к кромке и через 0,2 с возвращалась.
  it.each([
    ["прижата — едет вместе с сообщениями", 300, 0, 1],
    ["не прижата — прилипла", 0, -SHIFT, 0],
  ])("в ленте: %s", (_, alignSize, offset, opacity) => {
    const track = (base: number) => ({
      offset: base,
      motion: shared(0),
      base: shared(base),
    });
    const resize: IResizeMotion = { shift: track(SHIFT), reveal: track(0) };
    let drawn: SharedValue<number> | undefined;
    const renderer = render(
      alignSize,
      createElement(ListStickyFrame, {
        ...DAY,
        active: true,
        clipped: false,
        edge: "start",
        itemIndex: 0,
        resize,
        scrollLength: 600,
        children: (value: SharedValue<number>) => {
          drawn = value;

          return null;
        },
      }),
    );

    expect(drawn!.value).toBe(offset);
    expect(styleOf(renderer).opacity).toBe(opacity);
  });

  it.each([
    ["прижата — у кромки её нет", 300, 0],
    ["не прижата — стоит у кромки", 0, 1],
  ])("в слое поверх списка: %s", (_, alignSize, opacity) => {
    const renderer = render(
      alignSize,
      createElement(ListStickyPin, {
        config: CONFIG,
        extraData: undefined,
        renderItem: () => null,
      }),
    );

    expect(styleOf(renderer).opacity).toBe(opacity);
  });
});
