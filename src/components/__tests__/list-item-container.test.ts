import { act, createElement, useEffect } from "react";
import TestRenderer from "react-test-renderer";

import type { IAnchorListContextValue } from "../../model";
import { ListContextProvider, ListStore } from "../../model";

/** Ни Reanimated, ни нативные узлы в node не поднимаются, а нужно только дерево. */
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

const { ListItemContainer } =
  require("../ListItemContainer") as typeof import("../ListItemContainer");

const setup = () => {
  const store = new ListStore();
  const mounts: string[] = [];
  const Message = ({ name }: { name: string }) => {
    useEffect(() => {
      mounts.push(name);
      // Монтирование — один раз на строку: по нему и видно пересоздание.
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    return null;
  };
  const value = {
    store,
    runtime: {
      getKnownItemSize: () => 80,
      isItemSizeFixed: () => true,
      isItemSizeKnown: () => true,
      addRowNode: () => () => undefined,
      perf: {
        count: jest.fn(),
        enabled: false,
        merge: jest.fn(),
        sample: jest.fn(),
      },
      onItemCommitted: () => undefined,
      shouldRecycleItems: () => true,
    },
    scrollOffset: { value: 0 },
    stickyScroll: { value: 0 },
    expectedShift: { value: { from: -1, delta: 0 } },
    layout: {},
    sticky: [{ edge: "end", indices: [0], mode: "offset", size: 36 }],
    stickyPinned: { start: { value: -1 }, end: { value: -1 } },
    horizontal: false,
  } as unknown as IAnchorListContextValue;
  const bind = (key: string, edge: "end" | null) =>
    store.batch(() => {
      store.set("containerItemKey0", key);
      store.set("containerItemIndex0", 0);
      store.set("containerItemData0", key);
      store.set("containerItemType0", "in");
      store.set("containerItemSize0", 80);
      store.set("containerPosition0", 0);
      store.set("containerSticky0", edge);
    });

  bind("m1", "end");
  act(() => {
    TestRenderer.create(
      createElement(
        ListContextProvider,
        { value },
        createElement(ListItemContainer, {
          id: 0,
          extraData: undefined,
          renderItem: ({ itemKey }) =>
            createElement(Message, { name: itemKey }),
        }),
      ),
    );
  });

  return { bind, mounts };
};

describe("ListItemContainer — строка, переставшая прилипать", () => {
  it("не пересоздаётся: сообщение в ту же группу забирает у неё аватар", () => {
    // Пересозданная строка — это заново загруженная картинка и потерянное
    // состояние у сообщения, которое пользователь видит прямо сейчас.
    const { bind, mounts } = setup();

    expect(mounts).toEqual(["m1"]);
    act(() => bind("m1", null));

    expect(mounts).toEqual(["m1"]);
  });
});
