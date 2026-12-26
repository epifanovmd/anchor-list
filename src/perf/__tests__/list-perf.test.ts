import type { IFrameSource, IListPerfReport } from "../index";
import { addFrame, createFrameHistogram, ListPerf } from "../index";

const createSource = () => {
  let histogram = createFrameHistogram();
  const source: IFrameSource = {
    read: () => ({ ...histogram, bins: [...histogram.bins] }),
    start: jest.fn(),
    stop: jest.fn(),
  };

  return {
    add: (count: number, ms: number) => {
      for (let i = 0; i < count; i++) histogram = addFrame(histogram, ms);
    },
    source,
  };
};

const createPerf = () => {
  const js = createSource();
  const perf = new ListPerf(js.source);
  const reports: IListPerfReport[] = [];

  perf.setSink(report => reports.push(report));

  return { js, perf, reports };
};

const closeWindow = () => jest.advanceTimersByTime(1000);

describe("ListPerf", () => {
  beforeEach(() => {
    jest.useFakeTimers();
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it("выключенный не считает и не печатает", () => {
    const { perf, reports } = createPerf();

    perf.count("renderItem");
    perf.sample("scrollMs", 4);
    closeWindow();

    expect(reports).toEqual([]);
    expect(perf.getSnapshot().window.counters.renderItem).toBe(0);
  });

  it("отдаёт окно раз в секунду и начинает новое с нуля", () => {
    const { perf, reports } = createPerf();

    perf.start("чат");
    perf.count("renderItem", 3);
    closeWindow();
    perf.count("renderItem");
    closeWindow();

    expect(reports.map(({ window }) => window.counters.renderItem)).toEqual([
      3, 1,
    ]);
    expect(reports[0]).toMatchObject({ label: "чат", title: "окно" });
    expect(perf.getSnapshot().window.counters.renderItem).toBe(4);
    perf.stop();
  });

  it("простой не попадает ни в отчёт, ни в итог сессии", () => {
    // Ровные кадры стоящего экрана разбавляли просадки прокрутки: чем дольше
    // экран открыт, тем лучше выглядел список.
    const { js, perf, reports } = createPerf();

    perf.start("чат");
    js.add(30, 30);
    perf.count("scrollEvents");
    closeWindow();
    for (let second = 0; second < 5; second++) {
      js.add(60, 16.7);
      closeWindow();
    }
    perf.stop();

    const [, total] = reports;

    expect(reports).toHaveLength(2);
    expect(total).toMatchObject({
      durationMs: 1000,
      frames: { frames: 30, medianMs: 30 },
      title: "итог",
    });
  });

  it("два списка считаются порознь и вместе", () => {
    const { perf, reports } = createPerf();
    const feed = perf.createRecorder(() => "лента");
    const rail = perf.createRecorder(() => "карусель");

    perf.start("экран");
    feed.count("paintBlankFrames", 5);
    rail.sample("scrollMs", 2);
    feed.sample("scrollMs", 4);
    perf.count("renderItem");
    closeWindow();

    const [report] = reports;

    expect(report!.window.counters.paintBlankFrames).toBe(5);
    expect(report!.window.stats.scrollMs).toEqual({ count: 2, max: 4, sum: 6 });
    expect(
      report!.lists.map(({ label, window }) => [
        label,
        window.counters.paintBlankFrames,
        window.stats.scrollMs.sum,
      ]),
    ).toEqual([
      ["лента", 5, 4],
      ["карусель", 0, 2],
    ]);
    perf.stop();
  });

  it("безымянные списки не сливаются в один", () => {
    const { perf } = createPerf();
    const first = perf.createRecorder(() => undefined);
    const second = perf.createRecorder(() => undefined);

    perf.start("экран");
    for (let second_ = 0; second_ < 2; second_++) {
      first.count("cellRender");
      second.count("cellRender", 10);
      closeWindow();
    }

    expect(
      perf
        .getSnapshot()
        .lists.map(({ label, window }) => [label, window.counters.cellRender]),
    ).toEqual([
      ["список", 2],
      ["список 2", 20],
    ]);
    perf.stop();
  });

  it("частоту экрана узнаёт по потоку, который успевает", () => {
    // JS, ровно идущий по 17 мс на экране 120 Гц, сам по себе выглядит
    // безупречным экраном 60 Гц.
    const { js, perf, reports } = createPerf();
    const ui = createSource();

    perf.setUiFrames(ui.source);
    perf.start("чат");
    js.add(60, 16.7);
    ui.add(120, 8.3);
    perf.count("scrollEvents");
    closeWindow();

    expect(reports[0]!.uiFrames).toMatchObject({ droppedFrames: 0 });
    expect(reports[0]!.frames).toMatchObject({
      droppedFrames: 60,
      refreshMs: 1000 / 120,
    });
    expect(perf.getSnapshot().uiFrames).toMatchObject({ frames: 120 });
    perf.stop();
  });

  it("источник кадров UI, пришедший посреди сессии, сразу начинает счёт", () => {
    const { perf } = createPerf();
    const ui = createSource();

    perf.start("чат");
    perf.setUiFrames(ui.source);
    expect(ui.source.start).toHaveBeenCalledTimes(1);
    perf.stop();
    expect(ui.source.stop).toHaveBeenCalledTimes(1);
  });

  it("сборщик успевает к закрытию окна, отключённый — молчит", () => {
    const { perf, reports } = createPerf();
    const remove = perf.addCollector(() => perf.count("paintFrames", 7));

    perf.start("чат");
    closeWindow();
    remove();
    perf.count("renderItem");
    closeWindow();

    expect(reports.map(({ window }) => window.counters.paintFrames)).toEqual([
      7, 0,
    ]);
    perf.stop();
  });

  it("сообщает о включении — и тому, кто подписался позже", () => {
    const { perf } = createPerf();
    const listener = jest.fn();

    perf.start("чат");

    const unsubscribe = perf.subscribe(listener);

    perf.stop();
    unsubscribe();
    perf.start("чат");
    perf.stop();

    expect(listener.mock.calls).toEqual([[true], [false]]);
  });

  it("новая сессия закрывает прежнюю и начинает с нуля", () => {
    const { perf, reports } = createPerf();

    perf.start("первая");
    perf.count("renderItem", 5);
    perf.start("вторая");

    expect(reports.map(({ label, title }) => `${label} ${title}`)).toEqual([
      "первая окно",
      "первая итог",
    ]);
    expect(perf.getSnapshot().window.counters.renderItem).toBe(0);
    perf.stop();
  });

  it("без получателя отчёт снова уходит в консоль", () => {
    const { perf } = createPerf();
    const log = jest.spyOn(console, "log").mockReturnValue();

    perf.setSink();
    perf.start("чат");
    perf.count("renderItem");
    closeWindow();

    expect(log).toHaveBeenCalledWith(
      expect.stringContaining("[list·чат] окно"),
    );
    perf.stop();
    log.mockRestore();
  });
});
