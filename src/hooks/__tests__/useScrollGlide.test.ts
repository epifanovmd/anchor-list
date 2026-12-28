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

const setup = ({
  offset = 1000,
  inset = 0,
  horizontal = false,
  /** Нативный слой применяет команду кадром позже — как на устройстве. */
  isLagging = false,
  followsGrowth = false,
} = {}) => {
  mockReactions.length = 0;
  mockScrollTo.mockReset();

  const insetEnd = sharedValue(inset);
  const totalSize = sharedValue(CONTENT);
  const scrollOffset = sharedValue(offset);
  const isDragging = sharedValue(false);
  const scrollAdjust = sharedValue(0);
  let glide!: IScrollGlide;
  let asked: number | undefined;

  // Нативный слой применяет команду сразу: здесь важны решения, а не задержки.
  mockScrollTo.mockImplementation((_: unknown, x: number, y: number) => {
    if (isLagging) asked = y;
    else scrollOffset.value = horizontal ? x : y;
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
      followsGrowth,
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
      if (asked !== undefined) scrollOffset.value = asked;
      asked = undefined;
      react();
      path.push(scrollOffset.value);
    }

    return path;
  };

  return {
    glide,
    /** Нативный слой применил собственный сдвиг списка. */
    shift: (delta: number) => {
      scrollAdjust.value += delta;
      scrollOffset.value += delta;
      if (asked !== undefined) asked += delta;
    },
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
    // Трогается с места плавно, а не рывком.
    expect(path[0]! - 1000).toBeLessThan(path[4]! - path[3]!);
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

  it("ответ растёт порциями: лента едет ровно и встаёт у конца", () => {
    const { glide, run, totalSize } = setup({
      followsGrowth: true,
      offset: END,
    });
    let height = CONTENT;
    const path: number[] = [];

    for (let line = 0; line < 20; line++) {
      height += 24;
      totalSize.value = height;
      glide.start();
      path.push(...run(FRAME_MS * 8));
    }

    const steps = path.slice(80).map((to, i) => to - path[79 + i]!);

    expect(isAscending(path)).toBe(true);
    // Порция — 3 px на кадр; толчок был бы вдвое быстрее и почти до нуля.
    expect(Math.max(...steps)).toBeLessThan(4.5);
    expect(Math.min(...steps)).toBeGreaterThan(1.5);
    expect(run(1500).at(-1)).toBe(height - VIEWPORT);
    expect(glide.isGliding.value).toBe(false);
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

  it("сдвиг, случившийся до хода, в пути не учитывается второй раз", () => {
    const { glide, react, run, scrollAdjust, scrollOffset } = setup();

    react();
    scrollAdjust.value = 100;
    scrollOffset.value += 100;
    react();
    glide.start(400);

    expect(run(400).at(-1)).toBe(400);
  });

  it("сдвиг, бывший в пути на старте, в цели уже учтён", () => {
    // Цель считали по новой раскладке, а нативный слой сдвигает ленту кадром
    // позже: прибавленный к цели, сдвиг увёл бы строку на свою величину.
    const { glide, react, run, scrollAdjust, scrollOffset } = setup();

    react();
    scrollAdjust.value = 260;
    glide.start(660);
    scrollOffset.value += 260;

    expect(run(400).at(-1)).toBe(660);
  });

  it("сдвиг на ходу к концу — не новая цель: ход не начинается заново", () => {
    const { glide, run, scrollAdjust, scrollOffset, totalSize } = setup();

    glide.start();

    const before = run(160).at(-1)!;

    totalSize.value = CONTENT + 260;
    scrollAdjust.value = 260;
    scrollOffset.value += 260;

    const path = run(160);

    // Место на экране не дёрнулось, и доехал он в срок.
    expect(path[0]! - before - 260).toBeLessThan(80);
    expect(path[0]! - before - 260).toBeGreaterThanOrEqual(0);
    expect(path.at(-1)).toBe(END + 260);
  });

  it("сдвиг после прыжка не отрывает ленту от строки", () => {
    const { glide, run, scrollAdjust, scrollOffset } = setup();

    glide.jump(300);
    run(FRAME_MS * 2);
    scrollAdjust.value = 50;
    scrollOffset.value += 50;

    expect(run(FRAME_MS * 3)).toEqual([350, 350, 350]);
  });

  it("сдвиг до прыжка к прыжку не прибавляется", () => {
    const { glide, react, run, scrollAdjust, scrollOffset } = setup();

    react();
    scrollAdjust.value = 50;
    scrollOffset.value += 50;
    glide.jump(300);

    expect(run(FRAME_MS * 3)).toEqual([300, 300, 300]);
  });

  it("новая цель посреди хода: едет дальше с того же места", () => {
    const { glide, run } = setup();

    glide.start();

    const before = run(160).at(-1)!;

    glide.start(300);

    const path = run(400);

    expect(Math.abs(path[0]! - before)).toBeLessThan(150);
    // Разгоняться заново незачем: первый шаг длиннее следующих.
    expect(Math.abs(path[0]! - before)).toBeGreaterThan(
      Math.abs(path[1]! - path[0]!),
    );
    expect(path.at(-1)).toBe(300);
  });

  it("доехав до строки, держит её, пока едет клавиатура, и отпускает", () => {
    const { glide, run, scrollOffset } = setup();

    glide.start(400);
    run(340);
    scrollOffset.value = 430;
    expect(run(FRAME_MS)).toEqual([400]);
    expect(glide.isBusy()).toBe(true);

    run(400);
    expect(glide.isGliding.value).toBe(false);
    expect(glide.isBusy()).toBe(false);
  });

  it("к строке выше едет вверх, а не через конец", () => {
    const { glide, run } = setup();

    glide.start(400);

    expect(isAscending(run(300).reverse())).toBe(true);
  });

  it("прыжок посреди хода его отменяет", () => {
    const { glide, run } = setup();

    glide.start();
    run(100);
    glide.jump(300);

    expect(run(FRAME_MS * 4)).toEqual([300, 300, 300, 300]);
  });

  it("прыжок к концу стоит у него, пока конец едет вместе со сдвигом", () => {
    const { glide, run, scrollAdjust, scrollOffset, totalSize } = setup();

    glide.jump();
    run(FRAME_MS * 2);
    totalSize.value = CONTENT + 90;
    scrollAdjust.value = 90;
    scrollOffset.value += 90;

    expect(run(FRAME_MS * 2)).toEqual([END + 90, END + 90]);
  });

  it("цель ниже конца контента — встаёт у конца", () => {
    const { glide, run } = setup();

    glide.start(END + 500);

    expect(run(400).at(-1)).toBe(END);
  });

  it("новый ход не обрывается часами прежнего прыжка", () => {
    const { glide, run } = setup();

    glide.jump(300);
    run(200);
    glide.jump(500);
    run(160);

    // Первый прыжок отпустил бы ленту через 300 мс после себя.
    expect(glide.isGliding.value).toBe(true);
  });

  describe("нативный слой отстаёт на кадр", () => {
    it("новая цель посреди хода не отбрасывает ленту на кадр назад", () => {
      const { glide, run } = setup({ isLagging: true });

      glide.start();
      run(160);

      const asked = mockScrollTo.mock.calls.at(-1)![2] as number;

      glide.start();
      run(FRAME_MS);

      expect(mockScrollTo.mock.calls.at(-1)![2]).toBeGreaterThanOrEqual(asked);
    });

    it("сдвиги один за другим на ходу учитываются все", () => {
      const { glide, run, shift, totalSize } = setup({ isLagging: true });

      glide.start(400);
      for (const delta of [60, 40, -30, 90]) {
        run(48);
        totalSize.value += delta;
        shift(delta);
      }

      expect(run(400).at(-1)).toBe(560);
    });

    it("и на ходу к концу: он не начинается заново и доезжает в срок", () => {
      const { glide, run, shift, totalSize } = setup({ isLagging: true });

      glide.start();
      for (const delta of [60, 40]) {
        run(80);
        totalSize.value += delta;
        shift(delta);
      }

      expect(run(200).at(-1)).toBe(END + 100);
    });
  });

  it("в горизонтальном списке едет по X", () => {
    const { glide, run } = setup({ horizontal: true });

    glide.start(400);

    expect(run(400).at(-1)).toBe(400);
    expect(mockScrollTo.mock.calls.at(-1)).toEqual([{}, 400, 0, false]);
  });
});
