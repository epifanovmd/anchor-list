import {
  easeGlide,
  easeRetarget,
  getEndOffset,
  getGlideOffset,
} from "../scroll-glide";

describe("ход ленты", () => {
  const geometry = { baseHeight: 5000, insetEnd: 144, scrollLength: 700 };

  it("конец считается вместе с отступом, у короткого контента — ноль", () => {
    expect(getEndOffset(geometry)).toBe(4444);
    expect(getEndOffset({ ...geometry, baseHeight: 300 })).toBe(0);
  });

  it("встаёт у конца, каким бы он к этому времени ни стал", () => {
    const end = getEndOffset({ ...geometry, insetEnd: 56 });

    expect(getGlideOffset({ from: 4328, end, progress: 1 })).toBe(end);
  });

  it("поле схлопнулось на ходу — лента не проваливается за панелью", () => {
    // Сообщение высотой 116, панель за двенадцать кадров опускается на 88.
    const offsets = Array.from({ length: 19 }, (_, i) =>
      getGlideOffset({
        from: 4328,
        end: getEndOffset({
          ...geometry,
          insetEnd: 144 - 88 * Math.min(1, i / 12),
        }),
        progress: easeGlide(i / 18),
      }),
    );

    expect(Math.min(...offsets)).toBe(4328);
    // Конец уходит навстречу, но откат — единицы точек, а не вся панель.
    for (let i = 1; i < offsets.length; i++) {
      expect(offsets[i]! - offsets[i - 1]!).toBeGreaterThan(-3);
    }
    expect(offsets.at(-1)).toBe(4356);
  });

  it.each([
    ["с места", easeGlide],
    ["с новой целью", easeRetarget],
  ])("%s: кадр раньше старта никуда не сдвигает, конец точный", (_, ease) => {
    expect(ease(-0.1)).toBe(0);
    expect(ease(1)).toBe(1);
    expect(ease(1.1)).toBe(1);
  });
});
