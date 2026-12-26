/*
 * Хук здесь не хук: Reanimated подменён, реакции вызываются вручную — правило
 * про порядок вызова хуков проверяет несуществующее.
 */

import { act, createElement } from "react";
import type Animated from "react-native-reanimated";
import type { AnimatedRef, SharedValue } from "react-native-reanimated";
import TestRenderer from "react-test-renderer";

import type { IInsetEnd } from "../useInsetEnd";

/**
 * Реакции, заведённые хуком: тест вызывает их сам, кадрами.
 *
 * Префикс `mock` обязателен: только такие имена jest пускает внутрь фабрики
 * подмены модуля.
 */
const mockReactions: {
  prepare: () => unknown;
  react: (value: never) => void;
}[] = [];
const mockScrollTo = jest.fn();

/**
 * Reanimated в node не поднимается, а нужен здесь не он: проверяется решение
 * хука — просить ли у нативного скролла новое смещение. `useAnimatedReaction`
 * поэтому только запоминает пару, а кадры двигает тест.
 */
jest.mock("react-native-reanimated", () => ({
  __esModule: true,
  default: {},
  makeMutable: <T>(value: T) => ({ value }),
  useSharedValue: <T>(value: T) => ({ value }),
  useAnimatedReaction: (
    prepare: () => unknown,
    react: (value: never) => void,
  ) => mockReactions.push({ prepare, react }),
  scrollTo: (...args: unknown[]) => mockScrollTo(...args),
}));

// Импорт после мока: модуль тянет Reanimated на верхнем уровне.
const { useInsetEnd } = require("../useInsetEnd") as {
  useInsetEnd: (options: Record<string, unknown>) => IInsetEnd;
};

const sharedValue = <T>(value: T) => ({ value }) as SharedValue<T>;

const VIEWPORT = 500;
/** Контента заметно больше экрана: подъём достаётся смещению, а не выравниванию. */
const CONTENT = 20000;
/** Домашний индикатор: столько прибавляется к отступу вторым кадром. */
const HOME_INDICATOR = 34;

const setup = (
  options: {
    inset?: number;
    revealed?: boolean;
    horizontal?: boolean;
    /** Лента едет к цели или вот-вот поедет. */
    isGliding?: boolean;
    /** Короткий контент прижат к концу; число — прижатие, что в раскладке. */
    alignSize?: number;
    contentHeight?: number;
  } = {},
) => {
  mockReactions.length = 0;
  mockScrollTo.mockClear();

  const insetEnd = sharedValue(options.inset ?? 0);
  const scrollOffset = sharedValue(0);
  const revealed = sharedValue(options.revealed ?? false);
  const scrollAdjust = sharedValue(0);
  const isDragging = sharedValue(false);
  const isGliding = sharedValue(options.isGliding ?? false);

  const contentSize = sharedValue(CONTENT);
  const alignSize = sharedValue(options.alignSize ?? 0);
  const totalSize = sharedValue(options.contentHeight ?? CONTENT);
  let result!: IInsetEnd;

  // Хук зовётся из дерева: внутри он держит `useMemo`, а тому нужен рендер.
  const Probe = () => {
    result = useInsetEnd({
      insetEnd,
      alignItemsAtEnd: options.alignSize !== undefined,
      alignSize,
      totalSize,
      contentOrigin: sharedValue(0),
      footerSize: sharedValue(0),
      anchoredEndSpaceSize: sharedValue(0),
      scrollLength: sharedValue(VIEWPORT),
      contentSize,
      scrollRef: {} as AnimatedRef<Animated.ScrollView>,
      horizontal: options.horizontal ?? false,
      scrollOffset,
      isDragging,
      isMomentum: sharedValue(false),
      revealed,
      isGliding,
      scrollAdjust,
    });

    return null;
  };

  act(() => {
    TestRenderer.create(createElement(Probe));
  });

  /** Кадр: реакция читает свои входы и решает, что с ними делать. */
  const frame = () => {
    for (const { prepare, react } of mockReactions) {
      react(prepare() as never);
    }
  };

  /** Пришёл замер контента — и только он. */
  const settle = () => {
    const { prepare, react } = mockReactions[1]!;

    react(prepare() as never);
  };

  return {
    settle,
    insetEnd,
    scrollOffset,
    revealed,
    scrollAdjust,
    isDragging,
    isGliding,
    contentSize,
    alignSize,
    totalSize,
    result,
    frame,
  };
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

describe("useInsetEnd", () => {
  beforeAll(() => {
    (globalThis as IActEnvironment).IS_REACT_ACT_ENVIRONMENT = true;
    silenceRendererNotice();
  });

  it("не двигает смещение от отступа, который не менялся", () => {
    // Безопасная зона известна с первого же кадра — так бывает чаще всего.
    const { frame } = setup({ inset: HOME_INDICATOR, revealed: true });

    // Первый кадр задаёт точку отсчёта, следующий приходит от замера строки:
    // отступ на нём тот же самый, и двигать список не от чего.
    frame();
    frame();

    expect(mockScrollTo).not.toHaveBeenCalled();
  });

  it("не стирает сдвиг, которым список удержал позицию", () => {
    // Сообщение у конца выросло, пока поле схлопывалось: список сдвинул ленту на
    // 260, а отступ следующим кадром ставил её обратно от своего прошлого места.
    const { insetEnd, scrollOffset, scrollAdjust, frame } = setup({
      inset: 128,
      revealed: true,
    });
    const asked = () => mockScrollTo.mock.calls.at(-1)?.[2] as number;

    scrollOffset.value = 1000;
    frame();
    insetEnd.value = 118;
    frame();
    expect(asked()).toBe(990);

    // Попросили, но нативный слой ещё не применил: прибавлять рано.
    scrollOffset.value = 990;
    scrollAdjust.value = 260;
    insetEnd.value = 108;
    frame();
    expect(asked()).toBe(980);

    scrollOffset.value = 1240;
    insetEnd.value = 98;
    frame();
    expect(asked()).toBe(1230);
  });

  it("уступает ходу к концу: поле ввода схлопнулось вместе с отправкой", () => {
    // Отступ ехал за панелью и вёз ленту вниз, а прокрутка к новому сообщению в
    // это время шла вверх — сообщение оставалось под панелью.
    const { insetEnd, scrollOffset, frame } = setup({
      inset: 144,
      isGliding: true,
      revealed: true,
    });

    scrollOffset.value = 1000;
    frame();
    for (const inset of [120, 90, 56]) {
      insetEnd.value = inset;
      frame();
    }

    expect(mockScrollTo).not.toHaveBeenCalled();
  });

  it("короткий чат: трансформ добирает то, чего нет в раскладке", () => {
    const { alignSize, insetEnd, result, totalSize, frame } = setup({
      alignSize: 260,
      contentHeight: 200,
      inset: 40,
    });

    frame();
    expect(result.alignOffset.value).toBe(260);
    expect(result.alignMotion.value.motion).toBe(0);

    insetEnd.value = 240;
    frame();
    expect(result.alignMotion.value).toEqual({ inset: 240, motion: -200 });

    // Пришла раскладка с новой строкой: её половина уже в `alignSize`.
    totalSize.value = 250;
    alignSize.value = 210;
    frame();
    expect(result.alignMotion.value.motion).toBe(-200);
  });

  it("контент перерос вьюпорт с клавиатурой — слой встаёт у начала", () => {
    const { alignSize, insetEnd, result, totalSize, frame } = setup({
      alignSize: 60,
      contentHeight: 400,
      inset: 40,
    });

    frame();
    insetEnd.value = 240;
    frame();
    expect(result.alignOffset.value).toBe(0);
    expect(result.alignMotion.value.motion).toBe(-60);

    // Вставка при открытой клавиатуре: раскладка оставила свою половину прежней,
    // и двигать нечего ни в одном из кадров.
    totalSize.value = 480;
    alignSize.value = 60;
    frame();
    expect(result.alignMotion.value.motion).toBe(-60);
  });

  it("начальный отступ известен до первого кадра", () => {
    expect(setup({ inset: 40 }).result.alignMotion.value).toEqual({
      inset: 40,
      motion: 0,
    });
  });

  it("место под распорку появилось — остаток добирается вместе со сдвигом", () => {
    // Нативный слой обрезал запрошенное, а тем временем сверху пришла история.
    const stand = setup({ revealed: true });
    const { insetEnd, contentSize, scrollOffset, scrollAdjust } = stand;
    const { frame, settle } = stand;

    contentSize.value = 1500;
    scrollOffset.value = 1000;
    frame();
    insetEnd.value = 200;
    frame();
    expect(mockScrollTo).toHaveBeenLastCalledWith({}, 0, 1200, false);
    mockScrollTo.mockClear();

    scrollOffset.value = 1190;
    scrollAdjust.value = 260;
    scrollOffset.value += 260;
    contentSize.value = 2000;
    settle();

    expect(mockScrollTo).toHaveBeenLastCalledWith({}, 0, 1460, false);
  });

  it("нативный слой отстаёт на кадр — отступ идёт от своего, а не от него", () => {
    // Иначе каждый кадр клавиатуры терялся бы ещё не применённый остаток, и
    // контент к концу хода оставался бы ниже, чем должен.
    const { insetEnd, scrollOffset, frame } = setup({ revealed: true });

    scrollOffset.value = 1000;
    frame();
    for (const inset of [40, 90, 150]) {
      insetEnd.value = inset;
      frame();
    }

    expect(mockScrollTo).toHaveBeenLastCalledWith({}, 0, 1150, false);
  });

  it("ход к концу забрал ленту: отступ о своём остатке забывает", () => {
    const stand = setup({ revealed: true });
    const { insetEnd, isGliding, scrollOffset, frame, settle } = stand;

    scrollOffset.value = 1000;
    frame();
    insetEnd.value = 60;
    frame();
    isGliding.value = true;
    insetEnd.value = 40;
    frame();
    isGliding.value = false;
    mockScrollTo.mockClear();
    settle();

    expect(mockScrollTo).not.toHaveBeenCalled();
  });

  it("палец забрал ленту — отступ считает от неё, а не от своего прошлого", () => {
    const { insetEnd, scrollOffset, isDragging, frame } = setup({
      revealed: true,
    });

    scrollOffset.value = 1000;
    frame();
    insetEnd.value = 50;
    frame();
    isDragging.value = true;
    scrollOffset.value = 700;
    frame();
    isDragging.value = false;
    insetEnd.value = 60;
    frame();

    expect(mockScrollTo).toHaveBeenLastCalledWith({}, 0, 710, false);
  });

  it("не двигает смещение, пока список не показан", () => {
    const { insetEnd, revealed, frame } = setup();

    // Первый кадр с вьюпортом: отступ ещё не известен приложению.
    frame();

    // Безопасная зона доехала до того, как список показался.
    revealed.value = false;
    insetEnd.value = HOME_INDICATOR;
    frame();

    // Показывать было нечего: видимого содержимого ещё нет, а смещение
    // принадлежит доводке стартовой позиции. Подъём здесь уводит первую строку
    // за верхнюю кромку — это и видно при открытии.
    expect(mockScrollTo).not.toHaveBeenCalled();
  });

  it("поднимает смещение, когда отступ меняется у показанного списка", () => {
    const { insetEnd, revealed, frame } = setup();

    revealed.value = true;
    frame();

    insetEnd.value = HOME_INDICATOR;
    frame();

    expect(mockScrollTo).toHaveBeenCalledWith({}, 0, HOME_INDICATOR, false);
  });

  it("в горизонтальном списке смещение уходит в X", () => {
    // `scrollTo` принимает обе координаты, и промах здесь не ошибка типов:
    // список молча увёз бы поперечную ось вместо оси скролла, а отступ
    // остался бы неучтённым.
    const { insetEnd, revealed, frame } = setup({ horizontal: true });

    revealed.value = true;
    frame();

    insetEnd.value = HOME_INDICATOR;
    frame();

    expect(mockScrollTo).toHaveBeenCalledWith({}, HOME_INDICATOR, 0, false);
  });

  it("после показа считает отступ от того, каким он стал за время ожидания", () => {
    const { insetEnd, revealed, frame } = setup();

    frame();
    insetEnd.value = HOME_INDICATOR;
    frame();

    // Список показан, отступ с тех пор не менялся — двигать нечего.
    revealed.value = true;
    frame();

    expect(mockScrollTo).not.toHaveBeenCalled();
  });
});
