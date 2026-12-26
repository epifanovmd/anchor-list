import { isShiftApplied, resolveTargetShift } from "../own-shift";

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
