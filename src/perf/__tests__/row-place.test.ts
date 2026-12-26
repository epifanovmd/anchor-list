import type { INodeBox, IPlaceGate, IPlaceGateFrame } from "../row-place";
import { getPlaceInContent, passPlace } from "../row-place";

const VIEWPORT_TOP = 100;
const FRAME = 16;

/** Узлы контента так, как их видит дерево со своим смещением ленты. */
const nodeAt = (inContent: number, treeOffset: number): INodeBox => ({
  height: 80,
  pageX: VIEWPORT_TOP + inContent - treeOffset,
  pageY: VIEWPORT_TOP + inContent * 2 - treeOffset,
  width: 60,
  x: inContent,
  y: inContent * 2,
});

describe("getPlaceInContent", () => {
  it.each([
    ["вертикальный", false, 2600],
    ["горизонтальный", true, 1300],
  ])("%s список: место не зависит от смещения в дереве", (_, axis, place) => {
    // Смещение в нём отстаёт от настоящего на кадр: по месту в окне строка на
    // каждой вставке сверху улетала бы и возвращалась.
    expect(getPlaceInContent(nodeAt(1300, 0), nodeAt(16, 0), axis)).toBe(place);
    expect(getPlaceInContent(nodeAt(1300, 900), nodeAt(16, 900), axis)).toBe(
      place,
    );
  });
});

describe("passPlace", () => {
  const run = (
    frames: (Omit<IPlaceGateFrame, "now" | "offset"> & { offset?: number })[],
  ) => {
    let gate: IPlaceGate | undefined;

    return frames.map((frame, index) => {
      gate = passPlace(gate, { offset: 1000, ...frame, now: index * FRAME });

      return gate.shown;
    });
  };

  it("раскладка сменилась посреди долгой задачи: на экране ещё прежняя", () => {
    expect(
      run([
        { commit: 1, place: 240 },
        { commit: 1, place: 112 },
        { commit: 1, place: 112 },
        { commit: 2, place: 3064 },
      ]),
    ).toEqual([240, 240, 240, 3064]);
  });

  it("лента сдвинулась вместе со строкой — значит, раскладка уже на экране", () => {
    // Android монтирует раньше, чем JS успевает доложить: ожидание его слова
    // само дало бы рывок на всю высоту вставки.
    expect(
      run([
        { commit: 1, offset: 1000, place: 1168 },
        { commit: 1, offset: 1552.4, place: 1720.3 },
      ]),
    ).toEqual([1168, 1720.3]);
  });

  it("подтверждённый коммит принимается сразу: рывок на кадр не теряется", () => {
    expect(
      run([
        { commit: 1, place: 200 },
        { commit: 2, place: 228 },
        { commit: 3, place: 200 },
      ]),
    ).toEqual([200, 228, 200]);
  });

  it("плавный ход строки ведёт UI-поток: отстаёт первый кадр, не больше", () => {
    expect(
      run([200, 196, 190, 183, 180].map(place => ({ commit: 1, place }))),
    ).toEqual([200, 200, 190, 183, 180]);
  });

  it("раскладку сменил не список — ждать его слова вечно нельзя", () => {
    const places = run(
      Array.from({ length: 40 }, (_, frame) => ({
        commit: 1,
        place: frame === 0 ? 200 : 260,
      })),
    );

    expect(places[20]).toBe(200);
    expect(places.at(-1)).toBe(260);
  });

  it("раскладка вернулась, так и не дойдя до экрана", () => {
    expect(
      run([
        { commit: 1, place: 200 },
        { commit: 1, place: 260 },
        { commit: 1, place: 200 },
        { commit: 1, place: 260 },
      ]),
    ).toEqual([200, 200, 200, 200]);
  });
});
