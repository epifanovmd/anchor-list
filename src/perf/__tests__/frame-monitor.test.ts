import type { IFrameHistogram, IFrameSource } from "../index";
import {
  addFrame,
  createFrameHistogram,
  estimateRefreshMs,
  FrameLog,
  FrameMonitor,
  getFrameStats,
} from "../index";

const fill = (durations: number[]): IFrameHistogram =>
  durations.reduce(addFrame, createFrameHistogram());

const repeat = (count: number, ms: number) =>
  Array.from({ length: count }, () => ms);

/**
 * Кадры двигаются вручную: в node их никто не рисует, а замер обязан считать
 * ровно то, что ему подсунули.
 */
const runFrames = (monitor: FrameMonitor, durations: number[]) => {
  let now = 0;

  jest.spyOn(performance, "now").mockImplementation(() => now);

  const frames: FrameRequestCallback[] = [];

  globalThis.requestAnimationFrame = (callback: FrameRequestCallback) => {
    frames.push(callback);

    return frames.length;
  };

  monitor.start();

  for (const duration of durations) {
    now += duration;
    frames.pop()!(now);
  }
};

describe("getFrameStats", () => {
  it("считает медиану и p95 по длительностям кадров", () => {
    // Восемнадцать ровных кадров и два провала: среднее такие провалы утопили
    // бы в общей массе, а p95 обязан их показать.
    const stats = getFrameStats(fill([...repeat(18, 16.7), 120, 120]));

    expect(stats).toMatchObject({
      frames: 20,
      longFrames: 2,
      medianMs: 17,
      p95Ms: 120,
      worstMs: 120,
    });
  });

  it("на 120 Гц пропущенный кадр — просадка, а на 60 Гц такой кадр обычный", () => {
    // Порог в 24 мс, подобранный под 60 Гц, на быстрых экранах не видел ничего
    // короче трёх кадров.
    const frames = fill([...repeat(50, 8.3), 16.7, 16.7]);

    expect(getFrameStats(frames, 1000 / 120)).toMatchObject({
      droppedFrames: 2,
      longFrames: 2,
    });
    expect(getFrameStats(frames, 1000 / 60)).toMatchObject({
      droppedFrames: 0,
      longFrames: 0,
    });
  });

  it("долгий кадр — это столько пропусков, сколько обновлений он занял", () => {
    expect(getFrameStats(fill([100]), 1000 / 120).droppedFrames).toBe(11);
  });

  it("остановка длиннее распределения остаётся худшим кадром", () => {
    expect(getFrameStats(fill([16, 900])).worstMs).toBe(900);
  });

  it("без кадров — нули, а не NaN", () => {
    expect(getFrameStats(createFrameHistogram())).toMatchObject({
      droppedFrames: 0,
      frames: 0,
      medianMs: 0,
      p95Ms: 0,
      worstMs: 0,
    });
  });
});

describe("estimateRefreshMs", () => {
  it.each([
    [120, 8.3],
    [90, 11.1],
    [60, 16.7],
  ])("узнаёт экран %d Гц и среди долгих кадров", (rate, ms) => {
    const frames = fill([...repeat(20, ms), ...repeat(20, 40)]);

    expect(estimateRefreshMs(frames)).toBeCloseTo(1000 / rate, 3);
  });

  it("короткий кадр после опоздавшего экрана не ускоряет", () => {
    const frames = fill(
      Array.from({ length: 20 }, () => [16.7, 16.7, 24, 9.4]).flat(),
    );

    expect(estimateRefreshMs(frames)).toBeCloseTo(1000 / 60, 3);
  });

  it("поток, который не успевает никогда, о частоте не говорит", () => {
    expect(estimateRefreshMs(fill(repeat(50, 120)))).toBeUndefined();
  });

  it("по паре кадров не судит", () => {
    expect(estimateRefreshMs(fill([8, 8]))).toBeUndefined();
  });
});

describe("FrameMonitor", () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  it("копит кадры, пока идёт счёт, и отдаёт снимок", () => {
    const monitor = new FrameMonitor();

    runFrames(monitor, [16, 16]);

    const before = monitor.read();

    runFrames(monitor, []);
    monitor.stop();

    expect(getFrameStats(before).frames).toBe(2);
    expect(monitor.read()).toEqual(before);
  });
});

describe("FrameLog", () => {
  const createSource = () => {
    let histogram = createFrameHistogram();
    const source: IFrameSource = {
      read: () => ({ ...histogram, bins: [...histogram.bins] }),
      start: jest.fn(),
      stop: jest.fn(),
    };

    return {
      add: (durations: number[]) => {
        histogram = durations.reduce(addFrame, histogram);
      },
      log: new FrameLog(source),
    };
  };

  it("окно — только кадры с прошлого раза, и ни один не теряется", () => {
    const { add, log } = createSource();

    add([16]);
    log.start();
    add([16, 16]);
    expect(getFrameStats(log.take()).frames).toBe(2);
    add([90]);
    expect(getFrameStats(log.take())).toMatchObject({ frames: 1, worstMs: 90 });
  });

  it("процентили сессии считаются по всем кадрам, а не по худшему окну", () => {
    const { add, log } = createSource();

    log.start();
    add(repeat(100, 16));
    log.keep(log.take());
    add(repeat(4, 40));
    log.keep(log.take());

    expect(getFrameStats(log.getSession())).toMatchObject({
      frames: 104,
      medianMs: 16,
      p95Ms: 16,
    });
  });
});
