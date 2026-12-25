import { getEndTarget } from "../scroll-to-end";

describe("getEndTarget", () => {
  it("на Android анимация идёт к границе прокрутки, а не к высоте контента", () => {
    // Свой scrollToEnd там целится на экран дальше конца: лента упирается в
    // край в первой четверти анимации, и сообщение влетает рывком.
    expect(
      getEndTarget({ platform: "android", animated: true, maxScroll: 8000 }),
    ).toBeCloseTo(8001);
  });

  it("мгновенный переход и iOS обходятся нативной командой", () => {
    expect(
      getEndTarget({ platform: "android", animated: false, maxScroll: 8000 }),
    ).toBeUndefined();
    expect(
      getEndTarget({ platform: "ios", animated: true, maxScroll: 8000 }),
    ).toBeUndefined();
  });

  it("пока граница неизвестна, решает нативный слой", () => {
    expect(
      getEndTarget({ platform: "android", animated: true, maxScroll: 0 }),
    ).toBeUndefined();
  });
});
