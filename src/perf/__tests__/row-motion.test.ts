import type {
  IRowMotionResult,
  IRowWatch,
  IRowWatchFrame,
} from "../row-motion";
import { createRowMotion, trackRowMotion, watchRow } from "../row-motion";

const FRAME = 8;

/** Провести строку по местам кадр за кадром и дать ей встать. */
const run = (
  places: number[],
  isHeld: (frame: number) => boolean = () => true,
) => {
  const results: IRowMotionResult[] = [];
  let motion = createRowMotion(places[0]!, 0);
  const last = places[places.length - 1]!;
  const path = [...places, ...Array.from({ length: 20 }, () => last)];

  path.forEach((place, frame) => {
    const next = trackRowMotion(motion, {
      place,
      now: frame * FRAME,
      isHeld: isHeld(frame),
    });

    motion = next.motion;
    if (next.result) results.push(next.result);
  });

  return results;
};

describe("trackRowMotion", () => {
  it("строка стоит — сообщать не о чем", () => {
    expect(run([100, 100.3, 99.8, 100])).toEqual([]);
  });

  it("строка дёрнулась на один кадр и вернулась — это рывок без сдвига", () => {
    expect(run([100, 128, 100])).toEqual([{ drift: 0, jerk: 28 }]);
  });

  it("строка, обязанная стоять, уехала — это сдвиг без рывка", () => {
    expect(run([100, 120, 140])).toEqual([{ drift: 40, jerk: 0 }]);
  });

  it("лента едет в одну сторону к новому сообщению — ни сдвига, ни рывка", () => {
    expect(run([500, 480, 460, 440], () => false)).toEqual([
      { drift: 0, jerk: 0 },
    ]);
  });

  it("ехала к сообщению и по дороге отскочила — рывок на величину отскока", () => {
    expect(run([500, 460, 480, 420], () => false)).toEqual([
      { drift: 0, jerk: 20 },
    ]);
  });

  it("перелёт дальше конечного места — тоже рывок", () => {
    expect(run([500, 420, 440], () => false)).toEqual([{ drift: 0, jerk: 20 }]);
  });

  it("поехала сама, а ход ленты начался позже — обязанной стоять не была", () => {
    expect(run([100, 90, 60, 30], frame => frame < 2)).toEqual([
      { drift: 0, jerk: 0 },
    ]);
  });

  it("каждое движение считается от своего покоя", () => {
    const still = Array.from({ length: 20 }, () => 110);

    expect(run([100, 110, ...still, 130])).toEqual([
      { drift: 10, jerk: 0 },
      { drift: 20, jerk: 0 },
    ]);
  });
});

describe("watchRow", () => {
  /** Кадры подряд; последнему дают устояться. */
  const observe = (frames: Partial<IRowWatchFrame>[]) => {
    const results: IRowMotionResult[] = [];
    let watch: IRowWatch | undefined;
    let current: IRowWatchFrame = {
      epoch: 0,
      inset: 0,
      isHeld: false,
      key: "a",
      now: 0,
      place: 500,
    };

    [...frames, ...Array.from({ length: 20 }, () => ({}))].forEach(
      (frame, index) => {
        current = { ...current, ...frame, now: index * FRAME };

        const next = watchRow(watch, current);

        watch = next.watch;
        if (next.result) results.push(next.result);
      },
    );

    return results.filter(({ drift, jerk }) => drift > 0 || jerk > 0);
  };

  it("лента просела и доехала обратно к концу — рывок виден и у прилипания", () => {
    // Доезд начинается уже с просевшего места: начни здесь новое движение — и
    // от рывка на 40 точек осталась бы ровная поездка вверх.
    expect(
      observe([
        {},
        { epoch: 1 },
        { place: 540 },
        { place: 520 },
        { place: 500 },
      ]),
    ).toEqual([{ drift: 0, jerk: 40 }]);
  });

  it("удалили одно сообщение и прислали другое — разворот законный", () => {
    expect(
      observe([
        {},
        { epoch: 1, place: 530 },
        { place: 560 },
        { epoch: 2 },
        { place: 520 },
      ]),
    ).toEqual([]);
  });

  it("рывок, случившийся до нового повода, не теряется", () => {
    expect(
      observe([{}, { place: 530 }, { place: 505 }, { epoch: 1, place: 480 }]),
    ).toEqual([{ drift: 0, jerk: 25 }]);
  });

  it("клавиатура открылась и закрылась — лента ехала за ней", () => {
    expect(
      observe([
        { isHeld: true },
        { inset: 150, place: 350 },
        { inset: 300, place: 200 },
        { inset: 150, place: 350 },
        { inset: 0, place: 500 },
      ]),
    ).toEqual([]);
  });

  it("сообщение при открытой клавиатуре подбросило ленту — рывок", () => {
    expect(observe([{ inset: 300 }, { place: 471 }, { place: 500 }])).toEqual([
      { drift: 0, jerk: 29 },
    ]);
  });

  it("новый повод отсчитывается от места прошлого кадра, а не давнего покоя", () => {
    // Дрожание в доли точки: от покоя набралось бы на сдвиг, которого не было.
    expect(
      observe([{ isHeld: true }, { place: 500.9 }, { epoch: 1, place: 501.8 }]),
    ).toEqual([]);
  });

  it("место другой строки сдвигом прежней не считается", () => {
    expect(
      observe([{ isHeld: true }, { key: "b", place: 60 }, { place: 60 }]),
    ).toEqual([]);
  });

  it("строка, обязанная стоять, уехала при смене данных — сдвиг", () => {
    expect(observe([{ isHeld: true }, { place: 556 }])).toEqual([
      { drift: 56, jerk: 0 },
    ]);
  });
});
