import type { IScreenJump } from "../../core";
import type { IScreenNode } from "../../perf";
import { JumpWatcher } from "../jump-watcher";

const FRAME = 16;
const VIEWPORT = { size: 800, start: 100 };

const createNode = (
  get: () => { start: number; size: number },
  horizontal = false,
) =>
  ({
    measureInWindow: callback => {
      const { start, size } = get();

      if (horizontal) callback(start, 7, size, 9);
      else callback(7, start, 9, size);
    },
  }) as IScreenNode;

const setup = ({ horizontal = false } = {}) => {
  const state = {
    inset: 0,
    isInterrupted: false,
    isRiding: false,
    /** Где строка встанет, от начала вьюпорта. */
    place: 300 as number | undefined,
    row: { size: 100, start: 400 },
    scroll: 0,
  };
  const perf = {
    count: jest.fn(),
    enabled: true,
    merge: jest.fn(),
    sample: jest.fn(),
  };
  const watcher = new JumpWatcher({
    getInset: () => state.inset,
    getScroll: () => state.scroll,
    getViewport: () => createNode(() => VIEWPORT, horizontal),
    horizontal,
    isInterrupted: () => state.isInterrupted,
    perf,
  });
  const jump = (): IScreenJump => ({
    getNode: () => createNode(() => state.row, horizontal),
    getPlace: () => state.place,
    isRiding: () => state.isRiding,
    startedAt: Date.now(),
  });

  return {
    jump,
    perf,
    state,
    watcher,
    ride: (offsets: number[]) =>
      offsets.forEach(offset => {
        state.scroll = offset;
        jest.advanceTimersByTime(FRAME);
      }),
    samples: () =>
      Object.fromEntries(
        perf.sample.mock.calls.map(([name, value]) => [name, value]),
      ) as Record<string, number>,
  };
};

describe("JumpWatcher", () => {
  beforeEach(() => {
    jest.useFakeTimers();
    globalThis.requestAnimationFrame = (callback: FrameRequestCallback) =>
      setTimeout(() => callback(0), FRAME) as unknown as number;
    globalThis.cancelAnimationFrame = id => clearTimeout(id ?? undefined);
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it("считает время до остановки, а не до конца ожидания", () => {
    const { jump, perf, ride, samples, watcher } = setup();

    watcher.watch(jump());
    ride([100, 200, 300, 400, 500]);
    jest.advanceTimersByTime(1000);

    expect(samples()).toEqual({
      jumpErrorPx: 0,
      jumpHiddenPx: 0,
      jumpMs: 5 * FRAME,
    });
    expect(perf.count).not.toHaveBeenCalled();
    expect(perf.sample).toHaveBeenCalledTimes(3);
  });

  it("строка встала под клавиатуру: не промах, но её не видно", () => {
    // Так и было: место считалось от всего вьюпорта, и расчёт сходился.
    const { jump, ride, samples, state, watcher } = setup();

    state.inset = 390;
    state.row = { size: 148, start: 442 };
    state.place = 342;
    watcher.watch(jump());
    ride([500]);
    jest.advanceTimersByTime(1000);

    expect(samples()).toMatchObject({ jumpErrorPx: 0, jumpHiddenPx: 80 });
  });

  it("строка выше экрана целиком не помещается — это не потеря", () => {
    const { jump, ride, samples, state, watcher } = setup();

    state.row = { size: 1200, start: 100 };
    state.place = 0;
    watcher.watch(jump());
    ride([500]);
    jest.advanceTimersByTime(1000);

    expect(samples().jumpHiddenPx).toBe(0);
  });

  it("строка встала не туда, куда просили, — промах", () => {
    const { jump, perf, ride, samples, state, watcher } = setup();

    state.row = { size: 100, start: 420 };
    watcher.watch(jump());
    ride([500]);
    jest.advanceTimersByTime(1000);

    expect(samples().jumpErrorPx).toBe(20);
    expect(perf.count).toHaveBeenCalledWith("jumpMissed");
  });

  it("меряет по своей оси", () => {
    const { jump, ride, samples, state, watcher } = setup({ horizontal: true });

    state.row = { size: 100, start: 430 };
    watcher.watch(jump());
    ride([500]);
    jest.advanceTimersByTime(1000);

    expect(samples().jumpErrorPx).toBe(30);
  });

  it("пауза на полпути дальнего перехода — ещё не конец", () => {
    // Список прыгает поближе к цели, меряет строки и только потом едет.
    const { jump, perf, ride, samples, state, watcher } = setup();

    state.isRiding = true;
    watcher.watch(jump());
    ride([5000]);
    jest.advanceTimersByTime(600);
    expect(perf.sample).not.toHaveBeenCalled();

    ride([5100, 5200]);
    state.isRiding = false;
    jest.advanceTimersByTime(1000);
    expect(samples().jumpMs).toBe(FRAME + 600 - (600 % FRAME) + 2 * FRAME);
  });

  it("цель уже на месте — переход мгновенный", () => {
    const { jump, samples, watcher } = setup();

    watcher.watch(jump());
    jest.advanceTimersByTime(300);
    expect(samples()).toEqual({});

    jest.advanceTimersByTime(300);
    expect(samples().jumpMs).toBe(0);
  });

  it.each([
    [
      "палец забрал ленту",
      (list: ReturnType<typeof setup>) => {
        list.state.isInterrupted = true;
      },
    ],
    [
      "строку удалили",
      (list: ReturnType<typeof setup>) => {
        list.state.place = undefined;
      },
    ],
    [
      "замер выключили",
      (list: ReturnType<typeof setup>) => list.watcher.cancel(),
    ],
  ])("%s — судить не о чем", (_, interrupt) => {
    const list = setup();

    list.watcher.watch(list.jump());
    list.ride([100]);
    interrupt(list);
    jest.advanceTimersByTime(5000);

    expect(list.perf.sample).not.toHaveBeenCalled();
  });

  it("лента, которая не останавливается, не ждёт вечно", () => {
    const { jump, perf, ride, watcher } = setup();

    watcher.watch(jump());
    ride(Array.from({ length: 300 }, (_, index) => index * 10));

    expect(perf.sample).not.toHaveBeenCalled();
    expect(jest.getTimerCount()).toBe(0);
  });

  it("новый переход сменяет прежний", () => {
    const { jump, perf, ride, watcher } = setup();

    watcher.watch(jump());
    ride([100]);
    watcher.watch(jump());
    ride([200]);
    jest.advanceTimersByTime(1000);

    expect(perf.sample).toHaveBeenCalledTimes(3);
  });
});
