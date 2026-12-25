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
