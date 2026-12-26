/*
 * Хук здесь не хук: Reanimated подменён, кадры двигает тест. Проверяется не
 * анимация, а решения: кто ведёт ленту, куда и когда её отдаёт.
 */

import { act, createElement } from "react";
import type { SharedValue } from "react-native-reanimated";
import TestRenderer from "react-test-renderer";

import type { IScrollGlide, IScrollGlideOptions } from "../useScrollGlide";

const FRAME_MS = 16;

interface IMockTiming {
  isTiming: true;
  to: number;
  from: number;
  startedAt: number;
  duration: number;
}

const mockReactions: {
  prepare: () => unknown;
  react: (value: never) => void;
}[] = [];
const mockScrollTo = jest.fn();

/** Shared value, которая едет по часам теста, если ей присвоили анимацию. */
const mockShared = <T>(initial: T) => {
  let current: unknown = initial;

  return {
    get value() {
      const timing = current as IMockTiming;

      if (!timing?.isTiming) return current as T;

      const part = Math.min(
        1,
        (Date.now() - timing.startedAt) / timing.duration,
      );

      return (timing.from + (timing.to - timing.from) * part) as T;
    },
    set value(next: T) {
      const timing = next as unknown as IMockTiming;

      current = timing?.isTiming
        ? { ...timing, from: this.value, startedAt: Date.now() }
        : next;
    },
  };
};

jest.mock("react-native-reanimated", () => ({
  __esModule: true,
  default: {},
  makeMutable: <T>(value: T) => mockShared(value),
  useSharedValue: <T>(value: T) => {
    const { useState } = jest.requireActual<typeof import("react")>("react");

    return useState(() => mockShared(value))[0];
  },
  useDerivedValue: <T>(compute: () => T) => ({
    get value() {
      return compute();
    },
  }),
  useAnimatedReaction: (
    prepare: () => unknown,
    react: (value: never) => void,
  ) => mockReactions.push({ prepare, react }),
  withTiming: (to: number, { duration }: { duration: number }) => ({
    duration,
    isTiming: true,
    to,
  }),
  cancelAnimation: (shared: { value: number }) => {
    shared.value = Number(shared.value);
  },
  runOnUI: (worklet: unknown) => worklet,
  scrollTo: (...args: unknown[]) => mockScrollTo(...args),
}));

// Импорт после мока: модуль тянет Reanimated на верхнем уровне.
const { useScrollGlide } =
  require("../useScrollGlide") as typeof import("../useScrollGlide");

const VIEWPORT = 500;
const CONTENT = 2000;
const END = CONTENT - VIEWPORT;

const sharedValue = <T>(value: T) => mockShared(value) as SharedValue<T>;

const setup = ({ offset = 1000, inset = 0, horizontal = false } = {}) => {
  mockReactions.length = 0;
  mockScrollTo.mockReset();

  const insetEnd = sharedValue(inset);
  const totalSize = sharedValue(CONTENT);
  const scrollOffset = sharedValue(offset);
  const isDragging = sharedValue(false);
  const scrollAdjust = sharedValue(0);
  let glide!: IScrollGlide;

  // Нативный слой применяет команду сразу: здесь важны решения, а не задержки.
  mockScrollTo.mockImplementation((_: unknown, x: number, y: number) => {
    scrollOffset.value = horizontal ? x : y;
  });

  const Probe = () => {
    glide = useScrollGlide({
      anchoredEndSpaceSize: sharedValue(0),
      contentOrigin: sharedValue(0),
      footerSize: sharedValue(0),
      horizontal,
      insetEnd,
      isDragging,
      scrollAdjust,
      scrollLength: sharedValue(VIEWPORT),
      scrollOffset,
      scrollRef: {} as IScrollGlideOptions["scrollRef"],
      totalSize,
    });

    return null;
  };

  act(() => {
    TestRenderer.create(createElement(Probe));
  });

  const react = () => {
    for (const reaction of mockReactions) {
      reaction.react(reaction.prepare() as never);
    }
  };
  /** Прожить столько мс кадрами; отдаёт смещение после каждого. */
  const run = (ms: number) => {
    const path: number[] = [];

    for (let spent = 0; spent < ms; spent += FRAME_MS) {
      jest.advanceTimersByTime(FRAME_MS);
      react();
      path.push(scrollOffset.value);
    }

    return path;
  };

  return {
    glide,
    insetEnd,
    isDragging,
    react,
    run,
    scrollAdjust,
    scrollOffset,
    totalSize,
  };
};

const isAscending = (path: number[]) =>
  path.every((offset, i) => i === 0 || offset >= path[i - 1]! - 0.001);

describe("useScrollGlide", () => {
  beforeAll(() => {
    (
      globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
    ).IS_REACT_ACT_ENVIRONMENT = true;

    const { error } = console;

    jest.spyOn(console, "error").mockImplementation((...args) => {
      if (String(args[0]).includes("react-test-renderer is deprecated")) return;

      error(...args);
    });
  });

  beforeEach(() => {
    jest.useFakeTimers();
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it("доезжает до конца одним ходом, без возвратов и докрутки", () => {
    const { glide, run } = setup();

    glide.start();

    const path = run(400);

    expect(path[3]).toBeGreaterThan(1000);
    expect(path[3]).toBeLessThan(END);
    expect(isAscending(path)).toBe(true);
    expect(path.at(-1)).toBe(END);
    expect(glide.isGliding.value).toBe(false);
  });

  it("поле ввода схлопнулось посреди хода: конец берётся нынешний", () => {
    // Отправили многострочное сообщение: отступ уменьшается, пока лента едет к
    // новому. Взятый на старте конец оставил бы под сообщением пустоту.
    const { glide, insetEnd, run } = setup({ inset: 144 });

    glide.start();
    run(100);
    insetEnd.value = 56;

    expect(run(400).at(-1)).toBe(END + 56);
  });

  it("контент вырос посреди хода: едет к новому концу с нынешнего места", () => {
    const { glide, run, totalSize } = setup();

    glide.start();

    const before = run(160).at(-1)!;

    totalSize.value = CONTENT + 200;

    const path = run(180);

    // Прежний ход к этому времени кончился бы; новый начат с места роста.
    expect(isAscending([before, ...path])).toBe(true);
    expect(path[0]! - before).toBeLessThan(100);
    expect(path.at(-1)).toBeLessThan(END + 200);
    expect(run(200).at(-1)).toBe(END + 200);
  });

  it("палец забирает ленту сразу и насовсем", () => {
    const { glide, isDragging, run, scrollOffset } = setup();

    glide.start();
    run(100);
    isDragging.value = true;
    run(FRAME_MS);
    mockScrollTo.mockClear();
    scrollOffset.value = 1100;
    run(100);
    isDragging.value = false;
    run(400);

    expect(mockScrollTo).not.toHaveBeenCalled();
    expect(glide.isGliding.value).toBe(false);
  });

  it("после прыжка возвращает ленту, увезённую запоздавшей командой", () => {
    // На Android команда отступа, отправленная до прыжка к сообщению, доходит
    // после него: лента возвращалась на старое место.
    const { glide, run, scrollOffset } = setup();

    glide.jump(300);
    scrollOffset.value = 300;
    run(FRAME_MS);
    scrollOffset.value = 1000;

    expect(run(FRAME_MS)).toEqual([300]);
  });

  it("после прыжка к концу держит его, пока конец едет", () => {
    const { glide, insetEnd, run, scrollOffset } = setup();

    glide.jump();
    scrollOffset.value = END;
    insetEnd.value = 90;

    expect(run(FRAME_MS)).toEqual([END + 90]);
  });

  it("прыжок держит место недолго, потом ленту не трогает", () => {
    const { glide, run, scrollOffset } = setup();

    glide.jump(300);
    run(400);
    mockScrollTo.mockClear();
    scrollOffset.value = 1000;
    run(100);

    expect(mockScrollTo).not.toHaveBeenCalled();
    expect(glide.isGliding.value).toBe(false);
  });

  it("ожидание хода держит отступ в стороне и само кончается", () => {
    const { glide, run } = setup();

    glide.hold();
    expect(glide.isGliding.value).toBe(true);
    expect(glide.isBusy()).toBe(true);
    run(100);
    expect(mockScrollTo).not.toHaveBeenCalled();
    run(200);
    expect(glide.isGliding.value).toBe(false);
    expect(glide.isBusy()).toBe(false);
  });

  it("новое ожидание не обрывает идущий ход", () => {
    const { glide, run } = setup();

    glide.start();
    run(100);
    glide.hold();

    expect(run(400).at(-1)).toBe(END);
  });

  it("сдвиг, которым список удержал позицию, едет вместе с целью", () => {
    // Сверху пришла история: контент и смещение сдвинулись на 260, и строка, к
    // которой едем, теперь ниже на столько же.
    const { glide, run, scrollAdjust, scrollOffset, totalSize } = setup();

    glide.start(400);
    run(100);
    totalSize.value = CONTENT + 260;
    scrollAdjust.value = 260;
    scrollOffset.value += 260;

    expect(run(400).at(-1)).toBe(660);
  });

  it("в горизонтальном списке едет по X", () => {
    const { glide, run } = setup({ horizontal: true });

    glide.start(400);

    expect(run(400).at(-1)).toBe(400);
    expect(mockScrollTo.mock.calls.at(-1)).toEqual([{}, 400, 0, false]);
  });
});
