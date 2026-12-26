import { ListMetrics } from "../list-metrics";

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
