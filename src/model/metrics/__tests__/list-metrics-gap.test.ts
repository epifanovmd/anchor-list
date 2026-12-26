import { ListMetrics } from "../list-metrics";
import { createAnchorListSizeCache } from "../size-cache";

const createMetrics = () => new ListMetrics({ estimatedItemSize: 100 });

describe("ListMetrics — зазоры", () => {
  it("раскладывает строки с зазорами из данных", () => {
    const metrics = createMetrics();

    metrics.setItems(["a", "b", "c"], ["", "", ""], [0, 4, 12]);

    expect(metrics.getPosition(1)).toBe(104);
    expect(metrics.getPosition(2)).toBe(216);
    expect(metrics.getTotalSize()).toBe(316);
    expect(metrics.getGap(2)).toBe(12);
  });

  it("без зазоров раскладывает как раньше", () => {
    const metrics = createMetrics();

    metrics.setItems(["a", "b"], ["", ""]);

    expect(metrics.getPosition(1)).toBe(100);
    expect(metrics.getGap(1)).toBe(0);
  });

  it("сменившийся зазор двигает раскладку и при тех же ключах", () => {
    // Зазор — свойство пары строк: сообщение отредактировали, и оно сменило
    // автора группы. Ключи те же, а раскладка ниже поехала.
    const metrics = createMetrics();

    metrics.setItems(["a", "b", "c"], ["", "", ""], [0, 4, 4]);
    metrics.getTotalSize();
    metrics.setItems(["a", "b", "c"], ["", "", ""], [0, 4, 12]);

    expect(metrics.getPosition(2)).toBe(216);
    expect(metrics.getTotalSize()).toBe(316);
  });

  it("зазор перед первой строкой не применяется", () => {
    const metrics = createMetrics();

    metrics.setItems(["a", "b"], ["", ""], [20, 20]);

    expect(metrics.getPosition(0)).toBe(0);
    expect(metrics.getPosition(1)).toBe(120);
  });

  describe("строка ждёт замера", () => {
    // Зазор, занятый раньше самой строки, сдвигал соседей дважды: сначала на
    // него, потом на высоту. У конца чата низ проседал на 8 точек и
    // возвращался.
    const insertAt = (start: number, gaps: number | number[]) => {
      const metrics = createMetrics();
      const keys = ["a", "b", "c"];

      metrics.setItems(keys, ["", "", ""], 8);
      keys.forEach(key => metrics.setMeasuredSize(key, 100));
      metrics.getTotalSize();
      keys.splice(start, 0, "x");
      metrics.setItems(keys, ["", "", "", ""], gaps, {
        start,
        removed: 0,
        added: 1,
      });
      metrics.markPending("x");

      return metrics;
    };

    it.each([
      ["в начале", 0],
      ["между другими", 1],
      ["в конце", 3],
    ])("%s — соседи на прежних местах", (_, start) => {
      const metrics = insertAt(start, 8);

      expect(["a", "b", "c"].map(key => metrics.getPositionByKey(key))).toEqual(
        [0, 108, 216],
      );
      expect(metrics.getTotalSize()).toBe(316);
      expect(metrics.getSize(start)).toBe(0);

      metrics.setMeasuredSize("x", 50);
      expect(metrics.getTotalSize()).toBe(374);
    });

    it("свои зазоры у строк: место занимается тоже разом", () => {
      const metrics = insertAt(1, [0, 20, 8, 8]);

      expect(metrics.getPositionByKey("b")).toBe(108);
      metrics.setMeasuredSize("x", 50);
      expect(metrics.getPositionByKey("x")).toBe(120);
      expect(metrics.getPositionByKey("b")).toBe(178);
    });

    it("замера не дождались — строка встаёт по оценке вместе с зазором", () => {
      const metrics = insertAt(1, 8);

      metrics.clearPending();
      expect(metrics.getPositionByKey("b")).toBe(216);
      expect(metrics.getTotalSize()).toBe(424);
    });

    it("строку перед ждущей удалили: зазор не вычитается дважды", () => {
      const metrics = insertAt(1, 8);

      metrics.setItems(["x", "b", "c"], ["", "", ""], 8, {
        start: 0,
        removed: 1,
        added: 0,
      });

      expect(metrics.getPositionByKey("b")).toBe(0);
      expect(metrics.getTotalSize()).toBe(208);
    });

    it("ждут все строки — высота нулевая, а не отрицательная", () => {
      const metrics = createMetrics();

      metrics.setItems(["a", "b"], ["", ""], 8);
      metrics.markPending("a");
      metrics.markPending("b");

      expect(metrics.getTotalSize()).toBe(0);
    });
  });
});

describe("ListMetrics — пиксельная сетка", () => {
  const RATIO = 2.625;

  it("оценки и зазоры встают на целые пиксели", () => {
    // Дробная позиция округляется при каждом сдвиге по-своему: вставка сверху
    // двигала бы видимые строки на пиксель-другой то вверх, то вниз.
    const metrics = new ListMetrics({
      estimatedItemSize: 72,
      pixelRatio: RATIO,
      shiftStep: 1 / RATIO,
    });

    metrics.setItems(["a", "b", "c", "d"], ["", "", "", ""], [0, 2, 8, 2]);
    metrics.setMeasuredSize("a", 100 / RATIO);
    metrics.setMeasuredSize("b", 133 / RATIO);

    for (const index of [1, 2, 3]) {
      const pixels = metrics.getPosition(index) * RATIO;

      expect(pixels).toBeCloseTo(Math.round(pixels), 6);
    }
  });

  it("там, где сдвиг идёт целыми точками, оценка — целая", () => {
    // iOS: замеры кратны трети точки, а сдвинуть скролл можно только на целую.
    // Дробная оценка оставляла бы остаток — ленту на пиксель не на месте.
    const metrics = new ListMetrics({ estimatedItemSize: 72, pixelRatio: 3 });

    metrics.setItems(["a", "b", "c"], ["", "", ""]);
    metrics.setMeasuredSize("a", 100);
    metrics.setMeasuredSize("b", 101 + 1 / 3);

    expect(metrics.getSize(2)).toBe(101);
  });
});

describe("ListMetrics — правка на месте равна раскладке с нуля", () => {
  /** Повторяемая случайность: упавший прогон должен повториться. */
  const createRandom = (seed: number) => {
    let state = seed;

    return (limit: number) => {
      state = (state * 1103515245 + 12345) % 2147483648;

      return Math.floor((state / 2147483648) * limit);
    };
  };

  it.each([
    ["общий зазор", false],
    ["свой зазор у каждой пары", true],
  ])("%s: 300 случайных правок и замеров", (_name, isOwnGap) => {
    for (let seed = 1; seed <= 12; seed++) {
      const random = createRandom(seed);
      const metrics = createMetrics();
      const measured = new Map<string, number>();
      let keys = Array.from({ length: 12 }, (_, i) => `k${i}`);
      let next = keys.length;
      let salt = 0;
      const gapsOf = (list: string[]) =>
        isOwnGap
          ? list.map((key, i) =>
              i === 0 ? 0 : (Number(key.slice(1)) + i + salt) % 7,
            )
          : 8 + (salt % 2);
      const set = (key: string, size: number) => {
        measured.set(key, size);
        metrics.setMeasuredSize(key, size);
      };

      metrics.setItems(
        keys,
        keys.map(() => ""),
        gapsOf(keys),
      );
      keys.forEach(key => set(key, 50 + random(100)));

      for (let step = 0; step < 25; step++) {
        const start = random(keys.length + 1);
        const removed = Math.min(random(3), keys.length - start);
        const added = Array.from({ length: random(4) }, () => `k${next++}`);

        // Позиции досчитаны до случайного места: правка обязана это пережить.
        if (keys.length > 0) metrics.getPosition(random(keys.length));
        if (random(2)) metrics.getTotalSize();
        if (random(4) === 0) salt++;

        keys = [
          ...keys.slice(0, start),
          ...added,
          ...keys.slice(start + removed),
        ];
        metrics.setItems(
          keys,
          keys.map(() => ""),
          gapsOf(keys),
          {
            start,
            removed,
            added: added.length,
          },
        );
        added.forEach(key => metrics.markPending(key));
        if (random(2) && keys.length > 0) metrics.getSize(random(keys.length));
        added.forEach(key => set(key, 50 + random(100)));
        if (keys.length > 0) {
          set(keys[random(keys.length)]!, 50 + random(100));
        }

        const fresh = createMetrics();

        fresh.setItems(
          keys,
          keys.map(() => ""),
          gapsOf(keys),
        );
        keys.forEach(key => fresh.setMeasuredSize(key, measured.get(key)!));

        expect(metrics.getTotalSize()).toBeCloseTo(fresh.getTotalSize(), 6);
        keys.forEach((key, i) => {
          expect(metrics.getPosition(i)).toBeCloseTo(fresh.getPosition(i), 6);
          expect(metrics.getSize(i)).toBe(measured.get(key));
          expect(metrics.findIndexAtOffset(metrics.getPosition(i) + 1)).toBe(i);
        });
      }
    }
  });

  it("замер из общего кэша двигает и строки ниже", () => {
    // Соседний список измерил ту же строку: прочитанный размер новый, а
    // позиции посчитаны по прежнему — строка легла бы поверх следующей.
    const sizeCache = createAnchorListSizeCache();
    const metrics = new ListMetrics({ estimatedItemSize: 100, sizeCache });
    const other = new ListMetrics({ estimatedItemSize: 100, sizeCache });

    for (const list of [metrics, other]) {
      list.setItems(["a", "b"], ["", ""], 8);
      list.setMeasuredSize("a", 100);
      list.setMeasuredSize("b", 100);
    }
    expect(metrics.getPosition(1)).toBe(108);
    other.setMeasuredSize("a", 160);

    expect(metrics.getSize(0)).toBe(160);
    expect(metrics.getPosition(1)).toBe(168);
    expect(metrics.getTotalSize()).toBe(268);
  });
});
