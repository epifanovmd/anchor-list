import { getBlankPx, mergeSegments } from "../index";

const coverage = (segments: number[]) => ({ segments, start: 100, end: 2000 });

describe("mergeSegments", () => {
  it("склеивает строки, стоящие встык, и оставляет дыры", () => {
    expect(
      mergeSegments([
        { start: 100, end: 200 },
        { start: 200.6, end: 300 },
        { start: 500, end: 600 },
      ]),
    ).toEqual([100, 300, 500, 600]);
  });
});

describe("getBlankPx", () => {
  it("закрытый вьюпорт пустот не имеет", () => {
    expect(getBlankPx(coverage([100, 900]), 200, 500)).toBe(0);
  });

  it("считает полосу, куда скролл приехал раньше строк", () => {
    // Именно этот кадр прежний замер не видел: к проходу JS строки уже
    // привязаны, а на экране их ещё нет.
    expect(getBlankPx(coverage([100, 900]), 700, 500)).toBe(300);
  });

  it("считает дыру между строками", () => {
    expect(getBlankPx(coverage([100, 300, 500, 900]), 200, 500)).toBe(200);
  });

  it("шапку и место под последней строкой пустотой не считает", () => {
    expect(getBlankPx(coverage([100, 2000]), 0, 500)).toBe(0);
    expect(getBlankPx(coverage([100, 2000]), 1800, 500)).toBe(0);
  });
});
