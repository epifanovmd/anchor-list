import { easeResize } from "../resize-easing";

describe("easeResize", () => {
  it("кадр раньше старта никуда не сдвигает", () => {
    expect(easeResize(-0.045)).toBe(0);
  });

  it("идёт от нуля до единицы без возвратов и быстрее всего в начале", () => {
    const steps = Array.from({ length: 21 }, (_, i) => easeResize(i / 20));

    expect(steps[0]).toBe(0);
    expect(steps[20]).toBe(1);
    for (let i = 1; i < 20; i++) {
      expect(steps[i + 1]!).toBeGreaterThan(steps[i]!);
      expect(steps[i + 1]! - steps[i]!).toBeLessThan(steps[i]! - steps[i - 1]!);
    }
  });

  it("за концом хода остаётся на месте", () => {
    expect(easeResize(1.2)).toBe(1);
  });
});
