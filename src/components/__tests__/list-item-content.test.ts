import { act, createElement } from "react";
import TestRenderer from "react-test-renderer";

import type { IAnchorListContextValue } from "../../model";
import { ListContextProvider, ListStore } from "../../model";

jest.mock("react-native", () => ({
  StyleSheet: { absoluteFill: {}, create: <T>(styles: T) => styles },
  View: "View",
}));
jest.mock("react-native-reanimated", () => ({
  __esModule: true,
  default: { View: "Animated.View" },
}));

const { ListItemContent } =
  require("../ListItemContent") as typeof import("../ListItemContent");

const LAYOUT_HEIGHT = 100;
/** Экран разворачивается из кнопки: предок списка уменьшен. */
const ANCESTOR_SCALE = 0.14;

/** Узел отвечает как нативный: `measure` — с трансформами предков, `measureLayout` — без. */
const createNode = () => {
  const node = {
    measure: (done: (...frame: number[]) => void) =>
      done(0, 0, 300 * ANCESTOR_SCALE, LAYOUT_HEIGHT * ANCESTOR_SCALE, 0, 0),
    measureLayout: (
      relativeTo: unknown,
      done: (...frame: number[]) => void,
    ) => {
      expect(relativeTo).toBe(node);
      done(0, 0, 300, LAYOUT_HEIGHT);
    },
  };

  return node;
};

describe("ListItemContent", () => {
  it("под уменьшенным предком строка сохраняет настоящую высоту", () => {
    const setContainerItemSize = jest.fn();
    const value = {
      store: new ListStore(),
      runtime: {
        addRowNode: () => () => undefined,
        getKnownItemSize: () => undefined,
        isItemSizeFixed: () => false,
        isItemSizeKnown: () => false,
        onItemCommitted: () => undefined,
        perf: { count: jest.fn() },
        setContainerItemSize,
      },
      horizontal: false,
    } as unknown as IAnchorListContextValue;

    act(() => {
      TestRenderer.create(
        createElement(ListContextProvider, {
          value,
          children: createElement(ListItemContent, {
            id: 0,
            itemKey: "a",
            itemIndex: 0,
            itemData: {},
            itemType: "row",
            renderItem: () => null,
            extraData: undefined,
          }),
        }),
        { createNodeMock: createNode },
      );
    });

    expect(setContainerItemSize).toHaveBeenLastCalledWith(
      0,
      "a",
      LAYOUT_HEIGHT,
    );
  });
});
