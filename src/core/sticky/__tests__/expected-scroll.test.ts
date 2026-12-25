import { getExpectedScroll, NO_EXPECTED_SHIFT } from "../expected-scroll";
import { isPinnedAtEdge } from "../sticky-offset";

describe("getExpectedScroll", () => {
  it("пока сдвиг в пути, последнее сообщение не уходит за кромку", () => {
    // Строка выросла на 20 и уже стоит на новом месте, скролл — ещё на старом.
    const isPinned = (scroll: number) =>
      isPinnedAtEdge({
        edge: "end",
        position: 1000,
        size: 120,
        scrollLength: 500,
        scroll,
        contentOrigin: 0,
        edgeOffset: 0,
        limit: 1000,
        stickySize: 34,
      });

    expect(isPinned(600)).toBe(true);
    expect(isPinned(getExpectedScroll(600, { from: 600, delta: 20 }))).toBe(
      false,
    );
  });

  it("применённый сдвиг второй раз не прибавляется", () => {
    expect(getExpectedScroll(620, { from: 600, delta: 20 })).toBe(620);
  });

  it("палец увёл ленту — верно её смещение", () => {
    expect(getExpectedScroll(570, { from: 600, delta: 20 })).toBe(570);
  });

  it("без сдвига отдаёт смещение как есть, и у самого начала тоже", () => {
    expect(getExpectedScroll(0, NO_EXPECTED_SHIFT)).toBe(0);
  });
});
