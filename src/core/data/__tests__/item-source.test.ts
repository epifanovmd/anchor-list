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
