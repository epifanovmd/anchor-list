/*
 * Что нарисовано: место узла складывается из стиля раскладки и трансформа с
 * UI-потока. Каждая половина посчитана ядром верно, а на экране строка всё
 * равно прыгала — если половины сходились не в том кадре или не с тем знаком.
 */

import type { ReactElement } from "react";
import { act, createElement } from "react";
import type { SharedValue } from "react-native-reanimated";
import TestRenderer from "react-test-renderer";

import type { IAnchorListContextValue } from "../../model";
import { ListContextProvider, ListStore } from "../../model";
import type { AnchorListStickyEdge } from "../../types";

const mockReactions: {
  prepare: () => unknown;
  react: (value: never) => void;
}[] = [];
const mockTimings: { to: number; duration: number }[] = [];

jest.mock("react-native", () => ({
  StyleSheet: { absoluteFill: {}, create: <T>(styles: T) => styles },
  View: "View",
}));
const mockUseNativeMount = jest.fn();

jest.mock("../../hooks/useNativeMount", () => ({
  useNativeMount: (...args: unknown[]) => mockUseNativeMount(...args),
}));
jest.mock("react-native-reanimated", () => {
  const { useState } = jest.requireActual<typeof import("react")>("react");

  return {
    __esModule: true,
    default: { View: "Animated.View" },
    makeMutable: (value: unknown) => ({ value }),
    useAnimatedReaction: (
      prepare: () => unknown,
      react: (value: never) => void,
    ) => mockReactions.push({ prepare, react }),
    // Стиль считается при чтении: на устройстве он живёт отдельно от рендера.
    useAnimatedStyle: (compute: () => unknown) => ({ compute }),
    useDerivedValue: (compute: () => unknown) => ({
      get value() {
        return compute();
      },
    }),
    useSharedValue: (value: unknown) => useState(() => ({ value }))[0],
    // Ход ещё не тронулся: первый кадр обязан совпасть с прошлым.
    withTiming: (to: number, { duration }: { duration: number }) => {
      mockTimings.push({ to, duration });

      return 0;
    },
  };
});
jest.mock("react-native-worklets", () => ({ scheduleOnRN: () => undefined }));

const { ListContainers } =
  require("../ListContainers") as typeof import("../ListContainers");
const { ListItemContainer } =
  require("../ListItemContainer") as typeof import("../ListItemContainer");
const { ListScrollAdjust } =
  require("../ListScrollAdjust") as typeof import("../ListScrollAdjust");
const { ListStickyOverlay } =
  require("../ListStickyOverlay") as typeof import("../ListStickyOverlay");
const { ListStickyPin } =
  require("../ListStickyPin") as typeof import("../ListStickyPin");
const { useAnchorListItemReveal } =
  require("../../hooks/useAnchorListItemReveal") as typeof import("../../hooks/useAnchorListItemReveal");

const shared = <T>(value: T) => ({ value }) as SharedValue<T>;
const ROW = 80;

interface IStyle {
  flexDirection?: string;
  marginBottom?: number;
  marginLeft?: number;
  marginTop?: number;
  opacity?: number;
  overflow?: string;
  height?: number;
  left?: number;
  top?: number;
  zIndex?: number;
  transform?: { translateX?: number; translateY?: number }[];
}

const flatten = (style: unknown): IStyle => {
  if (!style) return {};
  if (Array.isArray(style)) {
    return Object.assign({}, ...style.map(flatten)) as IStyle;
  }

  const { compute } = style as { compute?: () => IStyle };

  return compute ? compute() : (style as IStyle);
};

const setup = ({ horizontal = false, sticky = [] as unknown[] } = {}) => {
  mockReactions.length = 0;
  mockTimings.length = 0;

  const store = new ListStore();
  const scrollOffset = shared(1000);
  const expectedShift = shared({ from: -1, delta: 0 });
  const stickyPinned = {
    start: shared(-1),
    end: shared(-1),
    startVisible: shared(false),
    endVisible: shared(false),
    startMotion: shared({ shift: 0, hidden: 0 }),
    endMotion: shared({ shift: 0, hidden: 0 }),
  };
  const geometry = { position: 0, size: ROW, limit: undefined };
  const onItemCommitted = jest.fn();
  const removeRowNode = jest.fn();
  const addRowNode = jest.fn((_id: number, _node: unknown) => removeRowNode);
  const value = {
    store,
    runtime: {
      getItemAt: () => "row",
      getItemKeyAt: () => "a",
      getStickyGeometry: () => geometry,
      getKnownItemSize: () => ROW,
      isItemSizeFixed: () => true,
      isItemSizeKnown: () => true,
      addRowNode,
      onAnchorCommitted: jest.fn(),
      onAnchorMounted: jest.fn(),
      perf: {
        count: jest.fn(),
        enabled: false,
        merge: jest.fn(),
        sample: jest.fn(),
      },
      onItemCommitted,
      shouldRecycleItems: () => true,
    },
    scrollOffset,
    stickyScroll: scrollOffset,
    expectedShift,
    layout: {},
    sticky,
    stickyPinned,
    horizontal,
  } as unknown as IAnchorListContextValue;

  store.set("scrollLength", 500);

  return {
    expectedShift,
    geometry,
    addRowNode,
    onItemCommitted,
    removeRowNode,
    scrollOffset,
    stickyPinned,
    store,
    bind: (position: number, edge: AnchorListStickyEdge | null = null) =>
      store.batch(() => {
        store.set("containerItemKey0", "a");
        store.set("containerItemIndex0", 0);
        store.set("containerItemData0", "a");
        store.set("containerItemType0", "row");
        store.set("containerItemSize0", ROW);
        store.set("containerPosition0", position);
        store.set("containerSticky0", edge);
      }),
    render: (child: ReactElement) => {
      let renderer!: TestRenderer.ReactTestRenderer;

      act(() => {
        renderer = TestRenderer.create(
          createElement(ListContextProvider, { value }, child),
          { createNodeMock: () => ({}) },
        );
      });

      return {
        renderer,
        /** Узлы от внешнего к внутреннему: стиль вместе с трансформом. */
        styles: () =>
          renderer.root
            .findAll(({ type }) =>
              ["View", "Animated.View"].includes(type as string),
            )
            .map(({ props }) => flatten(props.style)),
      };
    },
    frame: () => {
      for (const { prepare, react } of mockReactions) react(prepare() as never);
    },
  };
};

const topOf = ({ top = 0, transform }: IStyle) =>
  top + (transform?.[0]?.translateY ?? 0);

beforeAll(() => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

  const { error } = console;

  jest.spyOn(console, "error").mockImplementation((...args) => {
    if (String(args[0]).includes("react-test-renderer is deprecated")) return;

    error(...args);
  });
});

describe("ListScrollAdjust — сдвиг в пути", () => {
  beforeEach(() => {
    jest.useFakeTimers();
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it("прилипание узнаёт о сдвиге раньше нативного слоя", () => {
    // Иначе аватар растущего ответа на каждой порции уходил в слой копий и
    // обратно — моргал.
    const { expectedShift, render, scrollOffset, store } = setup();

    render(createElement(ListScrollAdjust));
    act(() => store.set("scrollAdjust", 20));
    expect(expectedShift.value).toEqual({ from: 1000, delta: 20 });

    // Нативный слой первый сдвиг применил: ждать осталось второго.
    scrollOffset.value = 1020;
    act(() => store.set("scrollAdjust", 50));
    expect(expectedShift.value).toEqual({ from: 1020, delta: 30 });
  });

  it("второй сдвиг, обогнавший первый, складывается с ним", () => {
    // Спиннер убран и страница вставлена двумя коммитами подряд: нативный слой
    // применит оба разом. По одному второму прилипание ждало бы не там.
    const { expectedShift, render, store } = setup();

    render(createElement(ListScrollAdjust));
    act(() => store.set("scrollAdjust", -128));
    act(() => store.set("scrollAdjust", 2824));

    expect(expectedShift.value).toEqual({ from: 1000, delta: 2824 });
  });

  it("не дождавшийся применения сдвиг к следующему не прибавляется", () => {
    const { expectedShift, render, store } = setup();

    render(createElement(ListScrollAdjust));
    act(() => store.set("scrollAdjust", 20));
    jest.advanceTimersByTime(200);
    act(() => store.set("scrollAdjust", 50));

    expect(expectedShift.value).toEqual({ from: 1000, delta: 30 });
  });

  it("не дождавшись применения, ожидание снимается", () => {
    const { expectedShift, render, store } = setup();

    render(createElement(ListScrollAdjust));
    act(() => store.set("scrollAdjust", 20));
    jest.advanceTimersByTime(200);

    expect(expectedShift.value.delta).toBe(0);
  });

  it("без сдвига ждать нечего", () => {
    const { expectedShift, render } = setup();
    const before = expectedShift.value;

    render(createElement(ListScrollAdjust));

    expect(expectedShift.value).toBe(before);
  });

  it("новый узел распорки нативный слой должен увидеть заново", () => {
    const { render, store } = setup();

    render(createElement(ListScrollAdjust));

    const before = mockUseNativeMount.mock.calls.at(-1)![0];

    act(() => store.set("contentSize", 40_000_000));
    expect(mockUseNativeMount.mock.calls.at(-1)![0]).not.toBe(before);
  });

  it("контент стал короче — опора не возвращается ближе", () => {
    // Вернись она — нативный слой принял бы это за сдвиг на миллионы точек.
    const { render, store } = setup();

    store.set("contentSize", 40_000_000);

    const { styles } = render(createElement(ListScrollAdjust));
    const far = styles()[0]!.top!;

    // Дальше любого места, куда можно доскроллить: ближняя опора теряла сдвиг.
    expect(far).toBeGreaterThan(40_000_000);

    act(() => store.set("contentSize", 1000));

    expect(styles()[0]!.top).toBe(far);
  });
});

describe("ListContainers — чужие строки не показываются", () => {
  const opacityOf = (readyToRender: boolean, concealed: boolean) => {
    const { render, store } = setup();

    store.set("readyToRender", readyToRender);
    store.set("concealed", concealed);

    return render(
      createElement(ListContainers, {
        alignMotion: shared({ inset: 0, motion: 0 }),
        extraData: undefined,
        renderItem: () => null,
        resizeDuration: 0,
      }),
    ).styles()[0]!.opacity;
  };

  it("до готовности и после подмены данных слой скрыт", () => {
    expect(opacityOf(true, false)).toBe(1);
    expect(opacityOf(false, false)).toBe(0);
    expect(opacityOf(true, true)).toBe(0);
  });

  it("место слоя — прижатие из раскладки и ход клавиатуры вместе", () => {
    const { render, store } = setup();

    store.set("alignSize", 260);

    const { styles } = render(
      createElement(ListContainers, {
        alignMotion: shared({ inset: 240, motion: -200 }),
        extraData: undefined,
        renderItem: () => null,
        resizeDuration: 0,
      }),
    );

    expect(topOf(styles()[0]!)).toBe(60);
  });

  it("прилипшая дата исчезает вместе со строками", () => {
    const { render, store } = setup({
      sticky: [{ edge: "start", indices: [0] }],
    });
    const { styles } = render(
      createElement(ListStickyOverlay, {
        extraData: undefined,
        renderItem: () => null,
      }),
    );

    expect(styles()[0]!.opacity).toBeUndefined();
    act(() => store.set("concealed", true));
    expect(styles()[0]!.opacity).toBe(0);
  });
});

describe("плавное изменение размера на экране", () => {
  /** Низ пузыря и подпись — содержимое, которое держится конца строки. */
  const Bubble = () => {
    const { edgeStyle } = useAnchorListItemReveal();

    return createElement("View" as never, { style: edgeStyle });
  };
  const row = (resizeDuration: number) =>
    createElement(ListItemContainer, {
      extraData: undefined,
      id: 0,
      renderItem: () => createElement(Bubble),
      resizeDuration,
    });

  it.each([
    ["обычная строка", null],
    ["строка с аватаром", "end" as const],
  ])("%s: в кадре новой раскладки стоит там же и едет на место", (_, edge) => {
    const { bind, render, store } = setup({
      sticky: [{ edge: "end", indices: [0], mode: "offset", size: 36 }],
    });

    bind(200, edge);

    const { styles } = render(row(250));

    expect(topOf(styles()[0]!)).toBe(200);
    mockTimings.length = 0;

    act(() =>
      store.batch(() => {
        store.set("containerPosition0", 260);
        store.set("containerShift0", -60);
      }),
    );

    expect(topOf(styles()[0]!)).toBe(200);
    expect(mockTimings).toEqual([{ to: 60, duration: 250 }]);
  });

  it("выросшая строка открывается окном: верх стоит, низ доезжает", () => {
    const { bind, render, store } = setup();

    bind(200);

    const { styles } = render(row(250));

    mockTimings.length = 0;
    act(() => {
      store.set("containerReveal0", 90);
    });

    const [slot, content] = styles();

    // Окно сдвинуто к началу на неоткрытое, содержимое — на столько же обратно.
    expect(topOf(slot!)).toBe(110);
    expect(content!.flexDirection).toBe("column");
    expect(topOf(slot!) + topOf(content!)).toBe(200);
    expect(mockTimings).toEqual([{ to: -90, duration: 250 }]);
  });

  it("низ пузыря стоит у открытого конца, а не у итогового", () => {
    const { bind, render, store } = setup();

    bind(200);

    const { styles } = render(row(250));
    const edge = () => styles().at(-1)!;

    expect(edge().marginTop).toBeUndefined();
    act(() => store.set("containerReveal0", 90));
    expect(edge()).toMatchObject({ marginBottom: 90, marginTop: -90 });
    expect(edge().transform).toEqual([{ translateY: -0 }]);
  });

  it("за кадром строка подрезана по своей длине, в кадре — нет", () => {
    const { bind, render, store } = setup();

    bind(200);

    const { styles } = render(row(250));

    expect(styles()[0]!.height).toBeUndefined();
    act(() => store.set("containerClipped0", true));
    expect(styles()[0]!.height).toBe(ROW);
  });

  it("в горизонтальном списке — то же по X", () => {
    const { bind, render, store } = setup({ horizontal: true });

    bind(200);

    const { styles } = render(row(250));

    act(() => store.set("containerReveal0", 90));
    expect(styles()[0]!.left).toBe(110);
    expect(styles()[1]!.flexDirection).toBe("row");
    expect(styles().at(-1)).toMatchObject({ marginLeft: -90 });
    expect(styles().at(-1)!.transform).toEqual([{ translateX: -0 }]);
  });

  it("без пропа строке не достаётся ни одной анимации", () => {
    const { bind, render, store } = setup();

    bind(200);

    const { renderer, styles } = render(row(0));

    act(() => store.set("containerShift0", -60));
    expect(styles()[0]!.top).toBe(200);
    expect(
      renderer.root.findAll(
        ({ type }) => (type as unknown) === "Animated.View",
      ),
    ).toHaveLength(0);
  });

  it("узел строки известен замеру, пока строка смонтирована", () => {
    const { addRowNode, bind, removeRowNode, render } = setup();

    bind(200);

    const { renderer } = render(row(0));

    expect(addRowNode).toHaveBeenCalledTimes(1);
    expect(addRowNode.mock.calls[0]![0]).toBe(0);

    act(() => renderer.unmount());
    expect(removeRowNode).toHaveBeenCalledTimes(1);
  });

  it("смонтированная строка идёт в счёт цены, а перерисованная — нет", () => {
    const { bind, onItemCommitted, render, store } = setup();

    bind(200);
    render(row(0));
    expect(onItemCommitted).toHaveBeenCalledTimes(1);

    act(() => store.set("containerItemData0", "правка"));
    expect(onItemCommitted).toHaveBeenCalledTimes(1);

    act(() => store.set("containerItemKey0", "b"));
    expect(onItemCommitted).toHaveBeenCalledTimes(2);
  });
});

describe("дата, прилипающая целиком", () => {
  const DAY = { edge: "start" as const, indices: [0] };
  const draw = (edge: AnchorListStickyEdge | null) => {
    const stand = setup({ sticky: [DAY] });
    let offset: SharedValue<number> | undefined;

    // Лента ушла на 300 дальше строки.
    stand.scrollOffset.value = 500;
    stand.bind(200, "start");

    const drawn = stand.render(
      createElement(ListItemContainer, {
        extraData: undefined,
        id: 0,
        renderItem: ({ stickyOffset }) => {
          offset = stickyOffset;

          return null;
        },
        resizeDuration: 250,
      }),
    );

    if (edge === null) act(() => stand.store.set("containerSticky0", null));

    return { ...stand, offset: () => offset, styles: drawn.styles };
  };

  it("едет к кромке вся строка, поверх соседей", () => {
    const { offset, styles } = draw("start");

    expect(topOf(styles()[0]!)).toBe(500);
    expect(offset()!.value).toBe(300);
    expect(styles()[0]!.zIndex).toBeGreaterThan(0);
  });

  it("переставшая быть якорем возвращается на место обычной строкой", () => {
    const { offset, styles } = draw(null);

    expect(topOf(styles()[0]!)).toBe(200);
    expect(offset()).toBeUndefined();
    expect(styles()[0]!.zIndex).toBeUndefined();
  });

  it("слой рисует копию активного якоря, а без него пуст", () => {
    const { render, store } = setup({ sticky: [DAY] });
    const renderItem = jest.fn((_: unknown) => null);

    render(
      createElement(ListStickyPin, {
        config: DAY,
        extraData: "extra",
        renderItem,
      }),
    );
    expect(renderItem).not.toHaveBeenCalled();
    act(() => store.set("activeStickyStartIndex", 0));

    expect(renderItem).toHaveBeenLastCalledWith(
      expect.objectContaining({ extraData: "extra", index: 0, itemKey: "a" }),
    );
  });
});

describe("аватар у нижней кромки — две копии", () => {
  const AVATAR = { edge: "end", indices: [0], mode: "offset", size: 36 };
  const config = {
    ...AVATAR,
    edge: "end" as const,
    mode: "offset" as const,
    renderOverlay: () => null,
  };
  const render = () => {
    const stand = setup({ sticky: [config] });
    let pinned: SharedValue<boolean> | undefined;

    // Строка наполовину за нижней кромкой: 500 вьюпорта, низ на 540.
    stand.scrollOffset.value = 0;
    stand.geometry.position = 460;
    stand.bind(460, "end");
    stand.store.set("activeStickyEndIndex", 0);
    stand.render(
      createElement(
        "View" as never,
        null,
        createElement(ListItemContainer, {
          extraData: undefined,
          id: 0,
          renderItem: ({ stickyPinned }) => {
            pinned = stickyPinned;

            return null;
          },
          resizeDuration: 250,
        }),
        createElement(ListStickyPin, {
          config,
          extraData: undefined,
          renderItem: () => null,
        }),
      ),
    );

    return { ...stand, isHidden: () => pinned!.value };
  };

  it("строка прячет свою, только когда видна копия в слое", () => {
    // Спрячься она раньше — на кадр аватара не было бы вовсе.
    const { frame, isHidden, stickyPinned } = render();

    expect(isHidden()).toBe(false);
    frame();
    expect(stickyPinned.endVisible.value).toBe(true);
    expect(isHidden()).toBe(true);
  });

  it("чужой аватар копию в слое не прячет и движения ему не навязывает", () => {
    const { frame, isHidden, stickyPinned, store } = render();

    frame();
    // У кромки рисуется уже другой ответ.
    stickyPinned.end.value = 7;
    act(() => {
      store.set("containerShift0", -100);
    });
    frame();

    expect(isHidden()).toBe(false);
    expect(stickyPinned.endMotion.value.shift).toBe(0);
  });

  it("слой знает, где строка нарисована, пока она едет", () => {
    // Иначе копия стояла бы у места из раскладки, а строка — у прежнего.
    const { frame, stickyPinned, store } = render();

    act(() => {
      store.batch(() => {
        store.set("containerShift0", -100);
        store.set("containerReveal0", 30);
      });
    });
    frame();
    expect(stickyPinned.endMotion.value).toEqual({ shift: -100, hidden: 30 });

    // Нарисована целиком над кромкой — копии в слое делать нечего.
    frame();
    expect(stickyPinned.endVisible.value).toBe(false);
  });
});
