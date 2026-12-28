import {
  easeGlide,
  easeRetarget,
  getEndOffset,
  getGlideOffset,
  stepFollow,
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

describe("следование за растущим концом", () => {
  const FRAME = 1000 / 60;

  /** Ход за концом, который прыгает на строку текста каждые `every` кадров. */
  const follow = (every: number, frames: number, line = 24) => {
    let state = { offset: 0, velocity: 0 };
    let end = 0;
    const steps: number[] = [];

    for (let i = 0; i < frames; i++) {
      if (i % every === 0) end += line;

      const next = stepFollow({ ...state, end, elapsed: FRAME });

      steps.push(next.offset - state.offset);
      state = next;
    }

    return { ...state, end, steps };
  };

  it("едет ровно: порция ответа не разгоняет и не тормозит ленту заново", () => {
    // Анимация, перезапущенная на каждой строке, ехала бы толчками: от полной
    // скорости почти до нуля и снова.
    const { steps } = follow(8, 240);
    const cruise = steps.slice(120);
    const average = 24 / 8;

    expect(Math.max(...cruise)).toBeLessThan(average * 1.5);
    expect(Math.min(...cruise)).toBeGreaterThan(average * 0.5);
  });

  it("скорость меняется плавно от кадра к кадру", () => {
    const { steps } = follow(8, 240);

    for (let i = 1; i < steps.length; i++) {
      expect(Math.abs(steps[i]! - steps[i - 1]!)).toBeLessThan(1.6);
    }
  });

  it("не проскакивает конец и встаёт точно на нём", () => {
    let state = { offset: 0, velocity: 0 };

    for (let i = 0; i < 90; i++) {
      state = stepFollow({ ...state, end: 100, elapsed: FRAME });
      expect(state.offset).toBeLessThanOrEqual(100);
    }

    expect(state).toEqual({ offset: 100, velocity: 0 });
  });

  it("не зависит от частоты кадров", () => {
    const run = (elapsed: number, frames: number) => {
      let state = { offset: 0, velocity: 0 };

      for (let i = 0; i < frames; i++) {
        state = stepFollow({ ...state, end: 300, elapsed });
      }

      return state.offset;
    };

    expect(run(1000 / 120, 24)).toBeCloseTo(run(1000 / 60, 12), 5);
  });
});
