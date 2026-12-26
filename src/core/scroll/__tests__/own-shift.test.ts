import { isShiftApplied } from "../own-shift";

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
