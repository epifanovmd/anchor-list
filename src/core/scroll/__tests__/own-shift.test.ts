import type { IOwnShiftFrame } from "../own-shift";
import {
  isShiftApplied,
  OWN_SHIFT_IDLE,
  resolveTargetShift,
  takeOwnShift,
} from "../own-shift";

describe("isShiftApplied", () => {
  const base = { requested: 1000, shift: 260 };

  it("пока смещение прежнее, сдвиг ещё в пути", () => {
    expect(isShiftApplied({ ...base, scroll: 1000 })).toBe(false);
    // Нативное отстаёт от запрошенного на кадр хода.
    expect(isShiftApplied({ ...base, scroll: 960 })).toBe(false);
  });

  it("виден в смещении — применён, и вверх тоже", () => {
    expect(isShiftApplied({ ...base, scroll: 1260 })).toBe(true);
    expect(isShiftApplied({ ...base, shift: -260, scroll: 742 })).toBe(true);
  });
});

describe("resolveTargetShift", () => {
  it("сдвиг, учтённый в цели, её не двигает", () => {
    expect(
      resolveTargetShift({ applied: -146, known: -146, pending: 0 }),
    ).toEqual({ known: 0, shift: 0 });
  });

  it("пришедший после старта двигает вместе с контентом", () => {
    expect(resolveTargetShift({ applied: 40, known: 0, pending: 0 })).toEqual({
      known: 0,
      shift: 40,
    });
  });

  it("забытый по времени не возвращается со следующим", () => {
    // Числа с устройства: −146 случился до прыжка и не дождался подтверждения, а
    // следующий, −18, вернул его обратно — сообщение встало на 146 ниже цели.
    const { known } = resolveTargetShift({
      applied: 0,
      known: -146,
      pending: 0,
    });

    expect(known).toBe(0);
    expect(resolveTargetShift({ applied: -18, known, pending: 0 }).shift).toBe(
      -18,
    );
  });

  it("пока ждём — помним", () => {
    expect(
      resolveTargetShift({ applied: 0, known: -146, pending: -146 }).known,
    ).toBe(-146);
  });
});

describe("takeOwnShift", () => {
  const play = (frames: IOwnShiftFrame[]) => {
    let state = OWN_SHIFT_IDLE;

    return frames.map(frame => {
      const taken = takeOwnShift(state, frame);

      state = taken.state;

      return taken.shift;
    });
  };
  const requested = 11070.5;

  it("сдвиг забирается один раз — когда виден в смещении", () => {
    expect(
      play([
        { adjust: -18, now: 0, requested, scroll: requested },
        { adjust: -18, now: 16, requested, scroll: requested - 18 },
        { adjust: -18, now: 32, requested: requested - 18, scroll: 11052.5 },
      ]),
    ).toEqual([0, -18, 0]);
  });

  it("дошёл раньше, чем о нём узнали, — не теряется", () => {
    // Журнал с занятого телефона: нативный слой сдвинул ленту, ход вернул её на
    // прежнюю цель, и только потом пришёл сигнал. Строка вставала на 18 выше.
    expect(
      play([
        { adjust: 0, now: 0, requested, scroll: requested },
        { adjust: 0, now: 16, requested, scroll: 11052.6 },
        { adjust: -17.9, now: 32, requested, scroll: requested },
        { adjust: -17.9, now: 48, requested: 11052.6, scroll: 11052.6 },
      ]),
    ).toEqual([0, 0, -17.9, 0]);
  });

  it("чужое расхождение за сдвиг не принимается", () => {
    expect(
      play([
        { adjust: 0, now: 0, requested, scroll: requested - 60 },
        { adjust: -18, now: 16, requested, scroll: requested },
      ]),
    ).toEqual([0, 0]);
  });

  it("не проявился вовремя — забывается", () => {
    expect(
      play([
        { adjust: 40, now: 0, requested, scroll: requested },
        { adjust: 40, now: 100, requested, scroll: requested },
        { adjust: 40, now: 116, requested, scroll: requested + 40 },
      ]),
    ).toEqual([0, 0, 0]);
  });
});
