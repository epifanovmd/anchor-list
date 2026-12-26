import { ListMetrics } from "../../../model";
import { ItemSource } from "../item-source";

interface IRow {
  id: string;
  kind?: string;
  height?: number;
}

const createSource = () => {
  const metrics = new ListMetrics({ estimatedItemSize: 100 });
  const source = new ItemSource<IRow>({ metrics });

  return { metrics, source };
};

const extractors = {
  keyExtractor: (item: IRow) => item.id,
};

const rows = (count: number, prefix = "k"): IRow[] =>
  Array.from({ length: count }, (_, index) => ({ id: `${prefix}${index}` }));

describe("ItemSource — зазоры", () => {
  it("общий зазор ставится перед каждой строкой, кроме первой", () => {
    const { metrics, source } = createSource();

    source.apply(rows(3), { ...extractors, gap: 8 });

    expect(metrics.getGap(0)).toBe(0);
    expect(metrics.getGap(1)).toBe(8);
    expect(metrics.getPosition(2)).toBe(216);
  });

  it("зазор по элементу перекрывает общий", () => {
    const { metrics, source } = createSource();

    source.apply(rows(3), {
      ...extractors,
      gap: 8,
      getItemGap: (_item, index) => (index === 2 ? 20 : 4),
    });

    expect(metrics.getGap(1)).toBe(4);
    expect(metrics.getGap(2)).toBe(20);
    expect(metrics.getTotalSize()).toBe(324);
  });

  it("без настройки зазоров нет", () => {
    const { metrics, source } = createSource();

    source.apply(rows(3), extractors);

    expect(metrics.getGap(1)).toBe(0);
    expect(metrics.getTotalSize()).toBe(300);
  });
});

describe("ItemSource", () => {
  it("разбирает данные в ключи и типы", () => {
    const { source } = createSource();

    source.apply([{ id: "a", kind: "photo" }, { id: "b" }], {
      ...extractors,
      getItemType: item => item.kind ?? "",
    });

    expect(source.getCount()).toBe(2);
    expect(source.getKey(0)).toBe("a");
    expect(source.getType(0)).toBe("photo");
    expect(source.getType(1)).toBe("");
    expect(source.getKey(5)).toBeUndefined();
    expect(source.getType(5)).toBe("");
  });

  it("передаёт объявленные размеры в метрики", () => {
    const { metrics, source } = createSource();

    source.apply([{ id: "a", height: 40 }, { id: "b" }], {
      ...extractors,
      getFixedItemSize: item => item.height,
    });

    expect(metrics.getSizeByKey("a")).toBe(40);
    expect(metrics.hasMeasured("b")).toBe(false);
  });

  it("не помечает ожидающими элементы первого наполнения", () => {
    const { metrics, source } = createSource();

    // Там новые все, и до измерений список всё равно не показан.
    source.apply(rows(3), extractors);

    expect(metrics.getPendingIndices()).toEqual([]);
  });

  it("не отводит места элементам, появившимся позже", () => {
    const { metrics, source } = createSource();

    source.apply(rows(3), extractors);
    for (const key of ["k0", "k1", "k2"]) metrics.setMeasuredSize(key, 50);

    source.apply([{ id: "new" }, ...rows(3)], extractors);

    expect(metrics.isPending("new")).toBe(true);
    expect(metrics.getSize(0)).toBe(0);
  });

  it("у большой пачки ждут замера только строки, ближайшие к прежним", () => {
    const { metrics, source } = createSource();

    source.apply(rows(1), extractors);
    metrics.setMeasuredSize("k0", 50);

    // Страница истории пришла, пока пользователь у верха: в кадр попадают
    // строки, прилегающие к тому, на что он смотрит. Встань они по оценке —
    // на кадр между ними видны полосы фоном списка. Дальние встают по среднему:
    // мерить разом всю страницу дороже, чем она того стоит.
    source.apply([...rows(40, "new"), ...rows(1)], extractors);

    expect(metrics.getPendingIndices()).toHaveLength(32);
    expect(metrics.isPending("new39")).toBe(true);
    expect(metrics.isPending("new8")).toBe(true);
    expect(metrics.isPending("new7")).toBe(false);
  });

  it("у большой пачки в конце ждут замера её первые строки", () => {
    const { metrics, source } = createSource();

    source.apply(rows(1), extractors);
    metrics.setMeasuredSize("k0", 50);

    source.apply([...rows(1), ...rows(40, "new")], extractors);

    expect(metrics.isPending("new0")).toBe(true);
    expect(metrics.isPending("new31")).toBe(true);
    expect(metrics.isPending("new32")).toBe(false);
  });

  it("при полной замене большой пачкой не ждёт ничего", () => {
    const { metrics, source } = createSource();

    source.apply(rows(1), extractors);
    metrics.setMeasuredSize("k0", 50);

    // Прежних строк не осталось — прилегать не к чему, всё по оценке.
    source.apply(rows(40, "new"), extractors);

    expect(metrics.getPendingIndices()).toEqual([]);
  });

  it("помечает пачку ровно по пределу", () => {
    const { metrics, source } = createSource();

    source.apply(rows(1), extractors);
    metrics.setMeasuredSize("k0", 50);

    source.apply([...rows(32, "new"), ...rows(1)], extractors);

    expect(metrics.getPendingIndices()).toHaveLength(32);
  });

  it("не считает появившимся элемент, оставшийся в данных", () => {
    const { metrics, source } = createSource();

    source.apply(rows(2), extractors);
    metrics.setMeasuredSize("k0", 50);
    metrics.setMeasuredSize("k1", 50);

    source.apply([...rows(2), { id: "tail" }], extractors);

    expect(metrics.getPendingIndices()).toEqual([2]);
  });

  it("справляется с полной сменой данных", () => {
    const { metrics, source } = createSource();

    source.apply(rows(3), extractors);
    source.apply([], extractors);

    expect(source.getCount()).toBe(0);
    expect(metrics.getTotalSize()).toBe(0);
  });
});

describe("ItemSource — правка данных на месте", () => {
  const counting = () => {
    const calls = { keys: 0 };
    const keyExtractor = (item: IRow) => {
      calls.keys++;

      return item.id;
    };

    return { calls, props: { keyExtractor } };
  };

  it("дозагрузка разбирает только новые строки", () => {
    const { source } = createSource();
    const { calls, props } = counting();
    const data = rows(1000);

    source.apply(data, props);
    calls.keys = 0;
    source.apply([...data, { id: "a" }, { id: "b" }], props);

    // Весь список заново — десятки миллисекунд на каждое сообщение.
    expect(calls.keys).toBe(2);
    expect(source.getKey(1001)).toBe("b");
  });

  it("вставка сверху сдвигает индексы прежних строк", () => {
    const { metrics, source } = createSource();
    const { calls, props } = counting();
    const data = rows(1000);

    source.apply(data, props);
    calls.keys = 0;
    source.apply([{ id: "a" }, { id: "b" }, ...data], props);

    expect(calls.keys).toBe(2);
    expect(metrics.getIndexByKey("k0")).toBe(2);
    expect(metrics.getIndexByKey("k999")).toBe(1001);
    expect(metrics.getIndexByKey("b")).toBe(1);
  });

  it("замечает строку, дописанную в прежний массив на месте", () => {
    const { source } = createSource();
    const { props } = counting();
    const data = rows(3);

    source.apply(data, props);
    // Частый приём: дописать и передать копию. Сравнение с самим прежним
    // массивом ничего нового не нашло бы.
    data.push({ id: "new" });
    source.apply([...data], props);

    expect(source.getCount()).toBe(4);
    expect(source.getKey(3)).toBe("new");
  });

  it("ключ, зависящий от индекса, пересчитывается у сдвинутых строк", () => {
    const { source } = createSource();
    const props = {
      keyExtractor: (_item: IRow, index: number) => `i${index}`,
    };
    const data = rows(3);

    source.apply(data, props);
    source.apply([{ id: "new" }, ...data], props);

    expect(source.getKey(1)).toBe("i1");
    expect(source.getKey(3)).toBe("i3");
  });

  it("новая функция извлечения разбирает список целиком", () => {
    const { source } = createSource();
    const data = rows(3);

    source.apply(data, extractors);
    source.apply(data, { keyExtractor: item => `new-${item.id}` });

    expect(source.getKey(0)).toBe("new-k0");
  });

  it("повторяющийся ключ не теряет адрес, когда один из двух удалён", () => {
    const { metrics, source } = createSource();
    const first = { id: "same" };
    const second = { id: "same" };
    const other = { id: "other" };

    source.apply([first, other, second], extractors);
    source.apply([first, other], extractors);

    expect(metrics.getIndexByKey("same")).toBe(0);
  });

  // Сверка с разбором с нуля: любая последовательность правок обязана привести
  // к той же раскладке, что и открытие списка сразу на итоговых данных.
  it.each([1, 2, 3, 4, 5, 6, 7, 8])(
    "после случайных правок раскладка та же, что с нуля (%i)",
    seed => {
      let state = seed * 7919;
      const random = (limit: number) => {
        state = (state * 1103515245 + 12345) % 2147483648;

        return Math.floor((state / 2147483648) * limit);
      };
      const props = {
        keyExtractor: (item: IRow) => item.id,
        getItemType: (item: IRow) => item.kind ?? "",
        getFixedItemSize: (item: IRow) => item.height,
        ...(seed % 2 === 0
          ? {
              gap: 3,
              getItemGap: (item: IRow) => (item.id.endsWith("3") ? 11 : 5),
            }
          : { gap: 7 }),
      };
      const { metrics, source } = createSource();
      let next = 0;
      const create = (): IRow => ({
        id: `r${next++}`,
        kind: random(2) === 0 ? "a" : "b",
        height: random(3) === 0 ? undefined : 20 + random(80),
      });
      const many = (count: number) => Array.from({ length: count }, create);
      const measured = new Map<string, number>();
      let data = many(60);

      source.apply(data, props);

      for (let step = 0; step < 60; step++) {
        const at = random(data.length + 1);
        const operation = random(6);

        if (operation === 0) data = [...data, ...many(1 + random(50))];
        else if (operation === 1) data = [...many(1 + random(50)), ...data];
        else if (operation === 2) {
          data = [
            ...data.slice(0, at),
            ...many(1 + random(4)),
            ...data.slice(at),
          ];
        } else if (operation === 3) {
          data = data.filter(
            (_, index) => index < at || index > at + random(9),
          );
        } else if (operation === 4) {
          data = data.map((row, index) =>
            index === at ? { ...row, height: 20 + random(80) } : row,
          );
        } else {
          data = [...data].reverse();
        }

        source.apply(data, props);

        // Позиции спрашиваются посреди правок: недосчитанный хвост и правка
        // поверх него — отдельный случай.
        metrics.getPosition(random(data.length + 1));
        if (random(2) === 0) metrics.getTotalSize();

        const row = data[random(data.length)];

        if (row && row.height === undefined) {
          const size = 30 + random(60);

          measured.set(row.id, size);
          metrics.setMeasuredSize(row.id, size);
        }
        if (random(3) === 0) metrics.clearPending();
      }

      metrics.clearPending();
      // Оценки зависят от истории замеров — сравниваются известные размеры.
      for (const row of data) {
        if (row.height !== undefined || measured.has(row.id)) continue;
        measured.set(row.id, 44);
        metrics.setMeasuredSize(row.id, 44);
      }

      const fresh = createSource();

      for (const [key, size] of measured) {
        fresh.metrics.setMeasuredSize(key, size);
      }
      fresh.source.apply(data, props);

      expect(metrics.getTotalSize()).toBeCloseTo(
        fresh.metrics.getTotalSize(),
        6,
      );
      data.forEach((row, index) => {
        expect(source.getKey(index)).toBe(row.id);
        expect(source.getType(index)).toBe(row.kind);
        expect(metrics.getIndexByKey(row.id)).toBe(index);
        expect(metrics.getPosition(index)).toBeCloseTo(
          fresh.metrics.getPosition(index),
          6,
        );
      });
    },
  );
});

describe("ItemSource — правка по частям равна полному разбору", () => {
  interface IItem {
    id: string;
  }

  const read = (metrics: ListMetrics) =>
    Array.from({ length: metrics.getCount() }, (_, index) => [
      metrics.getKey(index),
      metrics.getPosition(index),
      metrics.getSize(index),
    ]);

  it.each([
    ["тип", "getItemType", (_: IItem, index: number) => `t${index % 3}`],
    [
      "объявленный размер",
      "getFixedItemSize",
      (_: IItem, index: number) => 10 + index,
    ],
  ])("%s от индекса пересчитывается у сдвинутых строк", (_, name, extract) => {
    const options = {
      keyExtractor: (item: IItem) => item.id,
      [name]: extract,
    };
    const tail = ["a", "b", "c"].map(id => ({ id }));
    const metrics = new ListMetrics({ estimatedItemSize: 50 });
    const source = new ItemSource<IItem>({ metrics });

    source.apply(tail, options);
    source.apply([{ id: "new" }, ...tail], options);

    const fresh = new ListMetrics({ estimatedItemSize: 50 });
    const full = new ItemSource<IItem>({ metrics: fresh });

    full.apply([{ id: "new" }, ...tail], options);
    metrics.clearPending();
    expect(read(metrics)).toEqual(read(fresh));
    expect([0, 1, 2, 3].map(index => source.getType(index))).toEqual(
      [0, 1, 2, 3].map(index => full.getType(index)),
    );
  });

  it.each(["getItemType", "getFixedItemSize"])(
    "сменилась %s — список разбирается целиком",
    name => {
      const metrics = new ListMetrics({ estimatedItemSize: 50 });
      const source = new ItemSource<IItem>({ metrics });
      const data = ["a", "b"].map(id => ({ id }));
      const keyExtractor = (item: IItem) => item.id;
      const make = (value: number) =>
        name === "getItemType" ? () => `t${value}` : () => value;

      source.apply(data, { keyExtractor, [name]: make(10) });
      source.apply(data, { keyExtractor, [name]: make(20) });

      expect(
        name === "getItemType" ? source.getType(0) : metrics.getSize(0),
      ).toBe(name === "getItemType" ? "t20" : 20);
    },
  );
});

describe("ItemSource — большая пачка посреди списка", () => {
  it("ждут замера строки у обоих её краёв, а не с одного", () => {
    // Обе кромки вплотную к тому, на что смотрит пользователь.
    const { metrics, source } = createSource();
    const known = rows(10);

    source.apply(known, extractors);
    source.apply(
      [...known.slice(0, 5), ...rows(100, "new"), ...known.slice(5)],
      extractors,
    );

    const pending = metrics
      .getPendingIndices()
      .map(index => Number(metrics.getKey(index)!.slice(3)))
      .sort((a, b) => a - b);

    expect(pending).toHaveLength(32);
    expect(pending.slice(0, 16)).toEqual(
      Array.from({ length: 16 }, (_, i) => i),
    );
    expect(pending.slice(16)).toEqual(
      Array.from({ length: 16 }, (_, i) => 84 + i),
    );
  });
});
