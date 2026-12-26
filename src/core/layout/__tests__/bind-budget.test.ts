import type { IContainerRequest } from "../../../model";
import { BindBudget, limitNewRequests } from "../bind-budget";

const request = (index: number): IContainerRequest => ({
  index,
  key: `k${index}`,
  type: "",
  stickyEdge: null,
});

const requests = (from: number, to: number) =>
  Array.from({ length: to - from + 1 }, (_, offset) => request(from + offset));

const indices = (list: IContainerRequest[]) => list.map(({ index }) => index);

const limitOf = (
  overrides: Partial<Parameters<typeof limitNewRequests>[0]> = {},
) =>
  indices(
    limitNewRequests({
      requests: requests(0, 19),
      start: 5,
      end: 9,
      startBuffered: 0,
      endBuffered: 19,
      direction: 1,
      limit: 8,
      isBound: () => false,
      isRequired: () => false,
      ...overrides,
    }),
  );

describe("limitNewRequests", () => {
  it("видимые строки раскладываются все, запас — сколько успеет", () => {
    // Пять видимых и три ближайшие по ходу: на экран они попадут этим кадром,
    // а не вместе с последней строкой запаса.
    expect(limitOf()).toEqual([5, 6, 7, 8, 9, 10, 11, 12]);
  });

  it("на движении к началу запас набирается сверху", () => {
    expect(limitOf({ direction: -1 })).toEqual([2, 3, 4, 5, 6, 7, 8, 9]);
  });

  it("уже нарисованные строки предела не тратят", () => {
    const bound = new Set(["k5", "k6", "k7", "k8", "k9", "k10", "k11"]);

    expect(limitOf({ limit: 3, isBound: key => bound.has(key) })).toEqual([
      5, 6, 7, 8, 9, 10, 11, 12, 13, 14,
    ]);
  });

  it("видимые не откладываются, даже когда не помещаются в кадр", () => {
    // Показать половину экрана вместо пустого — не выигрыш, но запас при этом
    // всё равно продвигается: иначе на тяжёлых строках он не набрался бы.
    expect(limitOf({ limit: 1 })).toEqual([5, 6, 7, 8, 9, 10, 11]);
  });

  it("обязательные строки запаса не откладываются", () => {
    expect(
      limitOf({ limit: 6, isRequired: ({ index }) => index === 19 }),
    ).toContain(19);
  });

  it("без предела возвращает тот же набор", () => {
    const all = requests(0, 19);

    expect(
      limitNewRequests({
        requests: all,
        start: 5,
        end: 9,
        startBuffered: 0,
        endBuffered: 19,
        direction: 0,
        limit: Infinity,
        isBound: () => false,
        isRequired: () => false,
      }),
    ).toBe(all);
  });
});

describe("BindBudget", () => {
  const createBudget = () => {
    const clock = { now: 0 };

    return { clock, budget: new BindBudget(() => clock.now) };
  };

  it("не ограничивает, пока цена строки неизвестна", () => {
    expect(createBudget().budget.getLimit()).toBe(Infinity);
  });

  it("считает предел из времени коммита пачки", () => {
    const { clock, budget } = createBudget();

    clock.now = 100;
    budget.onBind(10);
    // Строки сообщают о коммите по одной; время пачки — по последней.
    clock.now = 118;
    budget.onCommit();
    clock.now = 120;
    budget.onCommit();

    // Две миллисекунды на строку — четыре строки на половину кадра.
    expect(budget.getLimit()).toBe(4);
  });

  it("на лёгких строках предел выше любого запаса", () => {
    const { clock, budget } = createBudget();

    clock.now = 100;
    budget.onBind(10);
    clock.now = 101;
    budget.onCommit();

    expect(budget.getLimit()).toBeGreaterThanOrEqual(80);
  });

  it("не опускается до нуля на очень тяжёлых строках", () => {
    const { clock, budget } = createBudget();

    clock.now = 100;
    budget.onBind(1);
    clock.now = 160;
    budget.onCommit();

    expect(budget.getLimit()).toBe(2);
  });
});

describe("запас по частям — края", () => {
  it("стоящая лента набирает запас поровну, начиная с ближних", () => {
    expect(limitOf({ direction: 0 }).sort((a, b) => a - b)).toEqual(
      expect.arrayContaining([4, 5, 6, 7, 8, 9, 10]),
    );
  });

  it("строка за пределами запаса запрошена не ради него и нужна сразу", () => {
    expect(limitOf({ startBuffered: 2, endBuffered: 14, limit: 6 })).toEqual(
      expect.arrayContaining([0, 1, 15, 19]),
    );
  });

  it("новая цена сглаживается с прежней, а не заменяет её", () => {
    const clock = { now: 0 };
    const budget = new BindBudget(() => clock.now);
    const measure = (rows: number, ms: number) => {
      clock.now += 100;
      budget.onBind(rows);
      clock.now += ms;
      budget.onCommit();
    };

    measure(1, 1);
    // Одна тяжёлая строка не должна обрушить предел: 1 → 1.7 мс, не 3.3.
    measure(1, 1 + 7 / 3);
    expect(budget.getLimit()).toBe(4);
  });

  it("проход без новых строк прежнюю пачку не портит", () => {
    const clock = { now: 100 };
    const budget = new BindBudget(() => clock.now);

    budget.onBind(4);
    clock.now = 108;
    budget.onCommit();
    clock.now = 200;
    budget.onBind(0);
    clock.now = 300;
    budget.onCommit();

    expect(budget.getLimit()).toBe(4);
  });
});
