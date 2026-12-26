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

  it("клавиатура подняла короткий чат: последнее сообщение не за кромкой", () => {
    // Слой прижат на 300, клавиатура заняла 200 снизу и подняла его на столько
    // же. Без хода слоя низ последнего сообщения казался бы под ней.
    const isPinned = (alignMotion: number) =>
      isPinnedAtEdge({
        edge: "end",
        position: 200,
        size: 100,
        scrollLength: 600,
        scroll: getExpectedScroll(0, NO_EXPECTED_SHIFT, alignMotion),
        contentOrigin: 300,
        edgeOffset: 200,
        limit: undefined,
        stickySize: 34,
      });

    expect(isPinned(-200)).toBe(false);
    expect(isPinned(0)).toBe(true);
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
