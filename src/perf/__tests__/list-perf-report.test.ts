import type { IListPerfReport } from "../index";
import {
  createListPerfWindow,
  formatListPerfReport,
  mergeListPerfWindow,
} from "../index";

const report = (
  fill: (window: ReturnType<typeof createListPerfWindow>) => void,
  overrides: Partial<IListPerfReport> = {},
) => {
  const window = createListPerfWindow();

  fill(window);

  return formatListPerfReport({
    label: "наш",
    title: "окно",
    durationMs: 1000,
    frames: {
      frames: 58,
      longFrames: 3,
      droppedFrames: 5,
      refreshMs: 1000 / 60,
      worstMs: 48.2,
      medianMs: 16,
      p95Ms: 31,
    },
    window,
    lists: [],
    ...overrides,
  });
};

describe("formatListPerfReport", () => {
  it("печатает кадры всегда, остальные разделы — только с данными", () => {
    const lines = report(() => undefined).split("\n");

    expect(lines).toHaveLength(2);
    expect(lines[0]).toBe("[list·наш] окно 1.0с");
    expect(lines[1]).toBe(
      "  кадры JS  58fps из 60 · медиана 16мс · p95 31мс · пропущено 5 · длинных 3 · худший 48мс",
    );
  });

  it("считает среднее и максимум по каждой величине", () => {
    const text = report(window => {
      window.counters.scrollEvents = 2;
      window.stats.scrollPx = { count: 2, sum: 300, max: 200 };
      window.stats.lagPx = { count: 2, sum: 100, max: 80 };
    });

    expect(text).toContain("2 соб · 300px · лаг 50/80px");
  });

  it("отмечает отсутствие пустот, когда проходы были", () => {
    const text = report(window => {
      window.counters.rangeCalc = 4;
      window.stats.rangeMs = { count: 4, sum: 2, max: 0.8 };
      window.stats.windowItems = { count: 4, sum: 40, max: 11 };
      window.stats.containers = { count: 4, sum: 100, max: 27 };
    });

    expect(text).toContain("пустоты   нет");
  });

  it("печатает, сколько проходов шло без запаса по скорости", () => {
    const text = report(window => {
      window.counters.rangeCalc = 4;
      window.counters.passOverrun = 12;
      window.stats.rangeMs = { count: 4, sum: 2, max: 0.8 };
      window.stats.windowItems = { count: 4, sum: 40, max: 11 };
      window.stats.containers = { count: 4, sum: 100, max: 27 };
    });

    expect(text).toContain("без запаса 12");
  });

  it("отделяет второй проход компенсации от остальных", () => {
    const text = report(window => {
      window.counters.mvcpCapture = 24;
      window.counters.mvcpRestore = 25;
      window.counters.mvcpBySize = 24;
      window.counters.mvcpSecondPass = 18;
      window.stats.mvcpShiftPx = { count: 25, sum: 100, max: 96 };
    });

    expect(text).toContain("второй проход 18");
  });

  it("нормирует рендеры на пройденное расстояние", () => {
    // Вызовы renderItem список считает сам: приложение, которое о счётчике не
    // знает, видело здесь ноль.
    const text = report(window => {
      window.counters.cellRender = 40;
      window.stats.scrollPx = { count: 1, sum: 2000, max: 2000 };
    });

    expect(text).toContain("на 1000px 20");
  });

  it("печатает кадры UI-потока отдельной строкой", () => {
    const text = report(() => undefined, {
      uiFrames: {
        droppedFrames: 0,
        frames: 120,
        longFrames: 0,
        medianMs: 8,
        p95Ms: 9,
        refreshMs: 1000 / 120,
        worstMs: 12,
      },
    });

    expect(text).toContain("кадры UI  120fps из 120 · медиана 8мс");
  });

  it("говорит, что видел глаз: рывки, сдвиги, переходы и путь данных", () => {
    const text = report(window => {
      window.counters.rowJerk = 1;
      window.stats.rowJerkPx = { count: 1, sum: 28.6, max: 28.6 };
      window.counters.dataPaint = 2;
      window.stats.dataPaintMs = { count: 2, sum: 60, max: 40 };
      window.counters.jumpMissed = 1;
      window.stats.jumpMs = { count: 1, sum: 320, max: 320 };
      window.stats.jumpHiddenPx = { count: 1, sum: 148, max: 148 };
      window.stats.openMs = { count: 1, sum: 90, max: 90 };
    });

    expect(text).toContain("рывков 1 на 28.6/28.6px");
    expect(text).toContain("2 смен · до экрана 30/40мс");
    expect(text).toContain("мимо 1");
    expect(text).toContain("скрыто 148/148px");
    expect(text).toContain("показ     90/90мс");
  });

  it("раскладывает числа по спискам, когда их несколько", () => {
    const first = createListPerfWindow();
    const second = createListPerfWindow();

    first.counters.cellRender = 7;
    second.counters.rowJerk = 2;

    const lists = [
      { label: "лента", window: first },
      { label: "карусель", window: second },
    ];

    expect(report(() => undefined, { lists })).toMatch(
      /· лента: .*ячеек 7.*\n.*· карусель: .*рывков 2/,
    );
    expect(report(() => undefined, { lists: lists.slice(0, 1) })).not.toContain(
      "лента",
    );
  });
});

describe("mergeListPerfWindow", () => {
  it("складывает суммы и берёт больший максимум", () => {
    const target = createListPerfWindow();
    const source = createListPerfWindow();

    target.counters.rebind = 3;
    target.stats.blankPx = { count: 1, sum: 10, max: 10 };
    source.counters.rebind = 4;
    source.stats.blankPx = { count: 2, sum: 30, max: 25 };

    mergeListPerfWindow(target, source);

    expect(target.counters.rebind).toBe(7);
    expect(target.stats.blankPx).toEqual({ count: 3, sum: 40, max: 25 });
  });
});
