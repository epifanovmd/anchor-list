import type { INodeBox } from "../row-place";
import { getRowPlace } from "../row-place";

const VIEWPORT_TOP = 100;

/** Узлы контента так, как их видит дерево со своим смещением ленты. */
const nodeAt = (inContent: number, treeOffset: number): INodeBox => ({
  height: 80,
  pageX: VIEWPORT_TOP + inContent - treeOffset,
  pageY: VIEWPORT_TOP + inContent - treeOffset,
  width: 60,
  x: inContent,
  y: inContent,
});

describe("getRowPlace", () => {
  it.each([
    ["вертикальный", false, 80],
    ["горизонтальный", true, 60],
  ])("%s список: место от начала вьюпорта", (_, horizontal, size) => {
    const place = getRowPlace(nodeAt(1300, 1000), nodeAt(16, 1000), {
      horizontal,
      offset: 1000,
    });

    expect(place).toEqual({ end: 300 + size, start: 300 });
  });

  it("вставка сверху: дерево о сдвиге ленты ещё не знает, а строка стоит", () => {
    // Сверху добавилось 4458 точек, нативный слой сдвинул ленту на столько же.
    // По месту в окне строка улетела бы на кадр и вернулась.
    const before = getRowPlace(nodeAt(1300, 1000), nodeAt(0, 1000), {
      horizontal: false,
      offset: 1000,
    });
    const after = getRowPlace(nodeAt(1300 + 4458, 1000), nodeAt(0, 1000), {
      horizontal: false,
      offset: 1000 + 4458,
    });

    expect(after).toEqual(before);
  });
});
