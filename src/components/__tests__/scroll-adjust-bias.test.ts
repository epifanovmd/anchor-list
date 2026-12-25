import { getAdjustBias } from "../scroll-adjust-bias";

describe("getAdjustBias", () => {
  it("на обычном контенте смещение точно до пикселя в float32", () => {
    // Узел стоит на «смещение плюс компенсация», а нативный слой считает его в
    // пикселях: далеко от нуля у float32 шаг больше пикселя.
    const bias = getAdjustBias(10_000);

    for (const pixels of [1, 2, 3, 1001, 26_247]) {
      const position = Math.fround(bias + pixels / 2.625);

      expect(Math.round(position * 2.625 - bias * 2.625)).toBe(pixels);
    }
  });

  it("опора всегда дальше любого места, куда можно доскроллить", () => {
    for (const content of [0, 5_000, 2_000_000, 9_000_000]) {
      expect(getAdjustBias(content)).toBeGreaterThanOrEqual(content * 2);
    }
  });

  it("меняется редко: контент подрастает, опора стоит", () => {
    expect(getAdjustBias(10_000)).toBe(getAdjustBias(900_000));
  });
});
