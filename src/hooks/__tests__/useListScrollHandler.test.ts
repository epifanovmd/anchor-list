/*
 * Хуки здесь не хуки: оба пакета Reanimated подменены обычными функциями,
 * поэтому обработчик собирается вне React — правило про порядок вызова хуков
 * тут проверяет несуществующее.
 */
/* eslint-disable react-hooks/rules-of-hooks */
import type { SharedValue } from "react-native-reanimated";

import type { IAnchorListScrollHandlerOptions } from "../useListScrollHandler";

/**
 * Reanimated в node-окружении не поднимается, а нужен здесь не он: обработчик —
 * обычный объект worklet-функций, и проверяется именно то, что он пишет.
 *
 * `useAnimatedScrollHandler` подменяется на «вернуть как есть»,
 * `useSharedValue` — на носитель значения.
 */
jest.mock("react-native-reanimated", () => ({
  useAnimatedScrollHandler: <THandlers>(handlers: THandlers) => handlers,
  useSharedValue: <TValue>(value: TValue) => ({ value }),
}));

jest.mock("react-native-worklets", () => ({
  scheduleOnRN: (fn: (...args: unknown[]) => void, ...args: unknown[]) =>
    fn(...args),
}));

// Импорт после моков: модуль тянет оба пакета на верхнем уровне.
const { useListScrollHandler } = require("../useListScrollHandler") as {
  useListScrollHandler: (
    options: IAnchorListScrollHandlerOptions,
  ) => IScrollHandlers;
};

const CONTENT_HEIGHT = 10000;
const VIEWPORT_HEIGHT = 700;
/** Дальше этого смещения скроллить некуда. */
const MAX_SCROLL = CONTENT_HEIGHT - VIEWPORT_HEIGHT;
/** Смещение вдали от обеих кромок: там работает шаг, а не досылка. */
const MIDDLE = 1000;
/** Значение поперечной оси: обработчик не должен взять его ни разу. */
const CROSS_AXIS_TRAP = 777;

/**
 * Событие скролла в том виде, в каком его читает обработчик.
 *
 * Обе оси сразу: нативное событие всегда несёт и ту, и другую, и проверять
 * нужно как раз то, что обработчик берёт из него нужную.
 */
interface IScrollEvent {
  contentOffset: { x: number; y: number };
  contentSize: { width: number; height: number };
  layoutMeasurement: { width: number; height: number };
}

interface IScrollHandlers {
  onScroll: (event: IScrollEvent) => void;
  onBeginDrag: (event: IScrollEvent) => void;
  onEndDrag: (event: IScrollEvent) => void;
  onMomentumBegin: (event: IScrollEvent) => void;
  onMomentumEnd: (event: IScrollEvent) => void;
}

const sharedValue = <T>(value: T) => ({ value }) as SharedValue<T>;

/**
 * Событие вертикального скролла.
 *
 * По другой оси нарочно стоят числа, которых обработчик увидеть не должен:
 * возьми он не ту, тест упадёт на конкретном значении, а не на «примерно там».
 */
const scrollTo = (y: number): IScrollEvent => ({
  contentOffset: { x: CROSS_AXIS_TRAP, y },
  contentSize: { width: CROSS_AXIS_TRAP, height: CONTENT_HEIGHT },
  layoutMeasurement: { width: CROSS_AXIS_TRAP, height: VIEWPORT_HEIGHT },
});

/** То же событие для горизонтального списка: оси поменяны местами. */
const scrollToX = (x: number): IScrollEvent => ({
  contentOffset: { x, y: CROSS_AXIS_TRAP },
  contentSize: { width: CONTENT_HEIGHT, height: CROSS_AXIS_TRAP },
  layoutMeasurement: { width: VIEWPORT_HEIGHT, height: CROSS_AXIS_TRAP },
});

const setup = (
  overrides: Partial<IAnchorListScrollHandlerOptions> = {},
): {
  handlers: IScrollHandlers;
  scrollOffset: SharedValue<number>;
  isDragging: SharedValue<boolean>;
  isMomentum: SharedValue<boolean>;
  onScroll: jest.Mock;
  /** Встать на смещение и забыть о нём: дальше проверяется только новое. */
  seed: (offset: number) => void;
} => {
  const scrollOffset = sharedValue(0);
  const isDragging = sharedValue(false);
  const isMomentum = sharedValue(false);
  const onScroll = jest.fn();

  const handlers = useListScrollHandler({
    scrollOffset,
    isDragging,
    isMomentum,
    onScroll,
    horizontal: false,
    onBeginDrag: jest.fn(),
    onEndDrag: jest.fn(),
    onMomentumEnd: jest.fn(),
    ...overrides,
  });

  const seed = (offset: number) => {
    handlers.onScroll(
      overrides.horizontal ? scrollToX(offset) : scrollTo(offset),
    );
    onScroll.mockClear();
  };

  return { handlers, scrollOffset, isDragging, isMomentum, onScroll, seed };
};

describe("useListScrollHandler", () => {
  it("пишет смещение во внутреннее значение на каждом событии", () => {
    const { handlers, scrollOffset } = setup();

    handlers.onScroll(scrollTo(MIDDLE + 5));
    expect(scrollOffset.value).toBe(MIDDLE + 5);

    handlers.onScroll(scrollTo(MIDDLE + 9));
    expect(scrollOffset.value).toBe(MIDDLE + 9);
  });

  it("публикует смещение наружу тем же кадром", () => {
    const published = sharedValue(0);
    const { handlers } = setup({ publishedScrollOffset: published });

    handlers.onScroll(scrollTo(MIDDLE + 42));

    expect(published.value).toBe(MIDDLE + 42);
  });

  /**
   * Та самая регрессия: наружу смещение уходило один раз при монтировании, и
   * всё, что на него подписано, стояло на нуле.
   */
  it("публикует смещение чаще, чем шаг пересчёта диапазона", () => {
    const published = sharedValue(0);
    const { handlers, onScroll, seed } = setup({
      publishedScrollOffset: published,
    });

    seed(MIDDLE);

    // Шаг пересчёта — 24px: такие движения в JS не уходят.
    handlers.onScroll(scrollTo(MIDDLE + 3));
    handlers.onScroll(scrollTo(MIDDLE + 7));

    expect(published.value).toBe(MIDDLE + 7);
    expect(onScroll).not.toHaveBeenCalled();
  });

  it("не требует публикуемого значения", () => {
    const { handlers, scrollOffset } = setup();

    expect(() => handlers.onScroll(scrollTo(MIDDLE))).not.toThrow();
    expect(scrollOffset.value).toBe(MIDDLE);
  });

  it("уводит пересчёт в JS, когда набрался шаг", () => {
    const { handlers, onScroll, seed } = setup();

    seed(MIDDLE);

    handlers.onScroll(scrollTo(MIDDLE + 10));
    expect(onScroll).not.toHaveBeenCalled();

    handlers.onScroll(scrollTo(MIDDLE + 30));
    expect(onScroll).toHaveBeenCalledWith(MIDDLE + 30, expect.any(Number));
  });

  it("берёт шаг перехода в JS из пропа", () => {
    const { handlers, onScroll, seed } = setup({ scrollThrottleDistance: 100 });

    seed(MIDDLE);

    // Больше умолчания, но меньше заданного шага — в JS не уходит.
    handlers.onScroll(scrollTo(MIDDLE + 40));
    expect(onScroll).not.toHaveBeenCalled();

    handlers.onScroll(scrollTo(MIDDLE + 120));
    expect(onScroll).toHaveBeenCalledWith(MIDDLE + 120, expect.any(Number));
  });

  it("без пропа шагает по умолчанию", () => {
    const { handlers, onScroll, seed } = setup();

    seed(MIDDLE);

    handlers.onScroll(scrollTo(MIDDLE + 23));
    expect(onScroll).not.toHaveBeenCalled();

    handlers.onScroll(scrollTo(MIDDLE + 24));
    expect(onScroll).toHaveBeenCalledTimes(1);
  });

  /**
   * Доскроллили до самого верха и не убрали палец. Последнее событие отличается
   * от предыдущего меньше чем на шаг, и без досылки оно до JS не доходит: флаг
   * «упёрлись в начало» загорался бы только после отпускания пальца, когда
   * точное смещение уходит отдельным событием.
   */
  it("досылает смещение у начала контента, не дожидаясь шага", () => {
    const { handlers, onScroll, seed } = setup();

    seed(MIDDLE);

    handlers.onScroll(scrollTo(10));
    handlers.onScroll(scrollTo(0));

    expect(onScroll).toHaveBeenLastCalledWith(0, expect.any(Number));
  });

  it("досылает смещение у конца контента", () => {
    const { handlers, onScroll, seed } = setup();

    seed(MAX_SCROLL - 40);

    handlers.onScroll(scrollTo(MAX_SCROLL - 20));
    handlers.onScroll(scrollTo(MAX_SCROLL));

    expect(onScroll).toHaveBeenLastCalledWith(MAX_SCROLL, expect.any(Number));
  });

  /**
   * Отметка времени снимается на UI-потоке, вместе со смещением.
   *
   * Считать её в JS нельзя: смещение относится к моменту события, а до
   * обработки проходит неизвестно сколько — на броске JS занят сильнее всего, и
   * скорость, посчитанная по этим двум часам, занижалась тем больше, чем
   * тяжелее шёл список.
   */
  it("отдаёт время события вместе со смещением", () => {
    const { handlers, onScroll, seed } = setup();

    seed(MIDDLE);

    const before = Date.now();

    handlers.onScroll(scrollTo(MIDDLE + 30));

    const [, time] = onScroll.mock.calls[0]!;

    expect(typeof time).toBe("number");
    expect(time).toBeGreaterThanOrEqual(before);
    expect(time).toBeLessThanOrEqual(Date.now());
  });

  it("не шлёт событие, когда смещение не изменилось", () => {
    const { handlers, onScroll, seed } = setup();

    seed(MIDDLE);

    // Палец тянет за кромку, а смещение стоит — слать нечего.
    handlers.onScroll(scrollTo(0));
    handlers.onScroll(scrollTo(0));
    handlers.onScroll(scrollTo(0));

    expect(onScroll).toHaveBeenCalledTimes(1);
  });

  it("пишет фазу жеста без захода в JS", () => {
    const { handlers, isDragging, isMomentum } = setup();

    handlers.onBeginDrag(scrollTo(0));
    expect(isDragging.value).toBe(true);

    handlers.onEndDrag(scrollTo(0));
    expect(isDragging.value).toBe(false);

    handlers.onMomentumBegin(scrollTo(0));
    expect(isMomentum.value).toBe(true);

    handlers.onMomentumEnd(scrollTo(0));
    expect(isMomentum.value).toBe(false);
  });

  it("публикует фазу жеста наружу отдельным значением", () => {
    // Своё значение держится отдельно от чужого: на нём висит компенсация
    // нижнего отступа, и чужая запись остановила бы её посреди хода.
    const published = sharedValue(false);
    const { handlers, isDragging } = setup({ publishedIsDragging: published });

    handlers.onBeginDrag(scrollTo(0));
    expect(published.value).toBe(true);
    expect(isDragging.value).toBe(true);

    handlers.onEndDrag(scrollTo(0));
    expect(published.value).toBe(false);
    expect(isDragging.value).toBe(false);
  });

  it("догоняет пересчёт остатком движения на конце жеста", () => {
    const { handlers, onScroll, seed } = setup();

    seed(MIDDLE);

    // Меньше шага — в JS не ушло.
    handlers.onScroll(scrollTo(MIDDLE + 8));
    expect(onScroll).not.toHaveBeenCalled();

    // Жест кончился: остаток обязан дойти, иначе диапазон останется старым.
    handlers.onEndDrag(scrollTo(MIDDLE + 8));
    expect(onScroll).toHaveBeenCalledWith(MIDDLE + 8, expect.any(Number));
  });
  /**
   * С `bounces` iOS тянет контент за кромку: смещение уходит в минус у начала и
   * за границу у конца. Это не позиция в контенте, а резинка — расчёт в JS
   * (диапазон, компенсация, пороги) обязан видеть кромку, а не перелёт.
   */
  describe("оттяжка за кромку", () => {
    it("не уводит в JS отрицательное смещение у начала", () => {
      const { handlers, onScroll, seed } = setup();

      seed(MIDDLE);
      handlers.onScroll(scrollTo(0));
      handlers.onScroll(scrollTo(-30));
      handlers.onScroll(scrollTo(-60));
      handlers.onEndDrag(scrollTo(-60));
      handlers.onMomentumEnd(scrollTo(-10));

      const offsets = onScroll.mock.calls.map(([offset]) => offset as number);

      expect(Math.min(...offsets)).toBe(0);
    });

    it("не гонит в JS каждый кадр резинки", () => {
      const { handlers, onScroll, seed } = setup();

      seed(0);
      handlers.onScroll(scrollTo(-10));
      handlers.onScroll(scrollTo(-40));
      handlers.onScroll(scrollTo(-80));

      expect(onScroll).not.toHaveBeenCalled();
    });

    it("не уводит в JS смещение за концом контента", () => {
      const { handlers, onScroll, seed } = setup();

      seed(MAX_SCROLL - 40);
      handlers.onScroll(scrollTo(MAX_SCROLL + 50));
      handlers.onEndDrag(scrollTo(MAX_SCROLL + 70));

      const offsets = onScroll.mock.calls.map(([offset]) => offset as number);

      expect(Math.max(...offsets)).toBe(MAX_SCROLL);
    });

    it("на UI-потоке и наружу отдаёт смещение как есть", () => {
      // Прилипающие копии и чужие эффекты (pull-to-refresh) едут вместе с
      // резинкой: им нужно настоящее смещение, а не зажатое.
      const published = sharedValue(0);
      const { handlers, scrollOffset } = setup({
        publishedScrollOffset: published,
      });

      handlers.onScroll(scrollTo(-45));

      expect(scrollOffset.value).toBe(-45);
      expect(published.value).toBe(-45);
    });
  });

  describe("внешние обработчики", () => {
    it("получают каждое событие каждой фазы", () => {
      const external = {
        onScroll: jest.fn(),
        onBeginDrag: jest.fn(),
        onEndDrag: jest.fn(),
        onMomentumBegin: jest.fn(),
        onMomentumEnd: jest.fn(),
      };
      const { handlers, seed } = setup({ externalHandlers: external });

      seed(MIDDLE);
      // Меньше шага: в JS не уходит, а наружу — обязано.
      handlers.onScroll(scrollTo(MIDDLE + 1));
      handlers.onBeginDrag(scrollTo(MIDDLE + 1));
      handlers.onEndDrag(scrollTo(MIDDLE + 2));
      handlers.onMomentumBegin(scrollTo(MIDDLE + 2));
      handlers.onMomentumEnd(scrollTo(MIDDLE + 3));

      expect(external.onScroll).toHaveBeenCalledTimes(2);
      expect(external.onScroll).toHaveBeenLastCalledWith(scrollTo(MIDDLE + 1));
      expect(external.onBeginDrag).toHaveBeenCalledWith(scrollTo(MIDDLE + 1));
      expect(external.onEndDrag).toHaveBeenCalledWith(scrollTo(MIDDLE + 2));
      expect(external.onMomentumBegin).toHaveBeenCalledWith(
        scrollTo(MIDDLE + 2),
      );
      expect(external.onMomentumEnd).toHaveBeenCalledWith(scrollTo(MIDDLE + 3));
    });

    it("получают событие резинки без зажима", () => {
      const onScroll = jest.fn();
      const { handlers } = setup({ externalHandlers: { onScroll } });

      handlers.onScroll(scrollTo(-45));

      expect(onScroll).toHaveBeenCalledWith(scrollTo(-45));
    });
  });

  describe("горизонтальная ось", () => {
    it("берёт смещение из X, а не из Y", () => {
      const { handlers, scrollOffset } = setup({ horizontal: true });

      handlers.onScroll(scrollToX(MIDDLE + 5));

      expect(scrollOffset.value).toBe(MIDDLE + 5);
    });

    it("не путает оси в вертикальном списке", () => {
      // Событие несёт обе оси всегда: возьми обработчик не ту, смещение
      // застыло бы на значении поперечной оси, а список — на первом кадре.
      const { handlers, scrollOffset } = setup();

      handlers.onScroll(scrollTo(MIDDLE + 5));

      expect(scrollOffset.value).toBe(MIDDLE + 5);
      expect(scrollOffset.value).not.toBe(CROSS_AXIS_TRAP);
    });

    it("считает кромку по ширине контента и вьюпорта", () => {
      // У самой кромки шаг не применяется — движение меньше шага обязано
      // дойти. Считай обработчик границу по высоте, кромка оказалась бы не
      // там, и флаг `isAtEnd` загорелся бы посреди контента.
      const { handlers, onScroll, seed } = setup({ horizontal: true });

      seed(MAX_SCROLL - 20);
      handlers.onScroll(scrollToX(MAX_SCROLL));

      expect(onScroll).toHaveBeenCalledWith(MAX_SCROLL, expect.any(Number));
    });

    it("досылает остаток движения по той же оси", () => {
      const { handlers, onScroll, seed } = setup({ horizontal: true });

      seed(MIDDLE);
      handlers.onScroll(scrollToX(MIDDLE + 8));
      expect(onScroll).not.toHaveBeenCalled();

      handlers.onEndDrag(scrollToX(MIDDLE + 8));
      expect(onScroll).toHaveBeenCalledWith(MIDDLE + 8, expect.any(Number));

      onScroll.mockClear();
      handlers.onMomentumEnd(scrollToX(MIDDLE + 30));
      expect(onScroll).toHaveBeenCalledWith(MIDDLE + 30, expect.any(Number));
    });
  });
});

describe("пустоты по кадрам — на UI-потоке", () => {
  const sample = (horizontal: boolean, offsets: number[]) => {
    const counted = sharedValue({
      frames: 0,
      blankFrames: 0,
      sumPx: 0,
      maxPx: 0,
    });
    const handlers = useListScrollHandler({
      blankProbe: {
        // Нарисовано 0–900 и 1000–3000 из 5000.
        coverage: sharedValue({
          segments: [0, 900, 1000, 3000],
          start: 0,
          end: 5000,
        }),
        counted,
      },
      horizontal,
      isDragging: sharedValue(false),
      isMomentum: sharedValue(false),
      onBeginDrag: jest.fn(),
      onEndDrag: jest.fn(),
      onMomentumEnd: jest.fn(),
      onScroll: jest.fn(),
      scrollOffset: sharedValue(0),
    } as unknown as IAnchorListScrollHandlerOptions);

    offsets.forEach(offset =>
      handlers.onScroll(horizontal ? scrollToX(offset) : scrollTo(offset)),
    );

    return counted.value;
  };

  it.each([
    ["вертикальный", false],
    ["горизонтальный", true],
  ])("%s список: каждый кадр сверяется с нарисованным", (_, horizontal) => {
    // Целиком закрыт; дыра 100; округление в 3 точки — не дыра; дыра 500.
    expect(sample(horizontal, [100, 500, 2303, 2800])).toEqual({
      frames: 4,
      blankFrames: 2,
      sumPx: 600,
      maxPx: 500,
    });
  });
});
