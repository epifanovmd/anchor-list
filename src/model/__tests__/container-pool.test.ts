import type { IContainerRequest } from "../container-pool";
import { ContainerPool } from "../container-pool";

const request = (index: number, key: string, type = ""): IContainerRequest => ({
  index,
  key,
  type,
  stickyEdge: null,
});

describe("ContainerPool", () => {
  it("выделяет контейнер под каждый элемент", () => {
    const pool = new ContainerPool();

    const result = pool.allocate([request(0, "a"), request(1, "b")]);

    expect(result.count).toBe(2);
    expect(result.changed).toHaveLength(2);
    expect(pool.getContainerByKey("a")).toBe(0);
    expect(pool.getContainerByKey("b")).toBe(1);
    expect(pool.getCount()).toBe(2);
  });

  it("сохраняет привязку, если элемент остался в диапазоне", () => {
    const pool = new ContainerPool();

    pool.allocate([request(0, "a"), request(1, "b")]);

    const containerForA = pool.getContainerByKey("a");
    const result = pool.allocate([request(0, "a"), request(1, "b")]);

    expect(result.changed).toHaveLength(0);
    expect(pool.getContainerByKey("a")).toBe(containerForA);
  });

  it("переиспользует контейнер, освободившийся при прокрутке", () => {
    const pool = new ContainerPool();

    pool.allocate([request(0, "a"), request(1, "b")]);

    const result = pool.allocate([request(1, "b"), request(2, "c")]);

    // "a" ушёл из диапазона, его контейнер забрал "c" — новых не создано.
    expect(result.count).toBe(2);
    expect(result.released).toEqual([0]);
    expect(pool.getContainerByKey("c")).toBe(0);
  });

  it("предпочитает свободный контейнер того же типа", () => {
    const pool = new ContainerPool();

    pool.allocate([request(0, "text1", "text"), request(1, "photo1", "photo")]);

    const textContainer = pool.getContainerByKey("text1")!;
    const photoContainer = pool.getContainerByKey("photo1")!;

    pool.allocate([]);
    pool.allocate([request(2, "photo2", "photo")]);

    expect(pool.getContainerByKey("photo2")).toBe(photoContainer);
    expect(pool.getContainerByKey("photo2")).not.toBe(textContainer);
  });

  it("не меняет обычный контейнер на sticky-структуру", () => {
    const pool = new ContainerPool();

    pool.allocate([request(0, "plain", "message")]);
    pool.allocate([]);
    const result = pool.allocate([
      { ...request(1, "sticky", "message"), stickyEdge: "end" },
    ]);

    // Свободный контейнер под sticky не пошёл — пул завёл второй.
    expect(result.count).toBe(2);
    expect(pool.getContainerByKey("sticky")).toBe(1);
  });

  it("обновляет индекс при сдвиге данных без смены контейнера", () => {
    const pool = new ContainerPool();

    pool.allocate([request(0, "a")]);

    const container = pool.getContainerByKey("a");
    const result = pool.allocate([request(5, "a")]);

    expect(pool.getContainerByKey("a")).toBe(container);
    expect(result.changed).toHaveLength(1);
    expect(result.changed[0]!.index).toBe(5);
  });

  it("замечает смену кромки прилипания без смены элемента", () => {
    const pool = new ContainerPool();

    pool.allocate([request(0, "a")]);

    const result = pool.allocate([{ ...request(0, "a"), stickyEdge: "start" }]);

    expect(result.changed).toHaveLength(1);
    expect(result.changed[0]!.stickyEdge).toBe("start");
    expect(pool.getBinding(0)!.stickyEdge).toBe("start");
  });

  it("освобождает все контейнеры на пустом диапазоне", () => {
    const pool = new ContainerPool();

    pool.allocate([request(0, "a"), request(1, "b")]);

    const result = pool.allocate([]);

    expect(result.released).toHaveLength(2);
    expect(pool.getContainerByKey("a")).toBeUndefined();
    expect(pool.getBinding(0)).toBeUndefined();
  });

  it("после сброса заново раздаёт существующие контейнеры", () => {
    const pool = new ContainerPool();

    pool.allocate([request(0, "a"), request(1, "b")]);
    pool.reset();

    expect(pool.getContainerByKey("a")).toBeUndefined();

    const result = pool.allocate([request(0, "x"), request(1, "y")]);

    // Контейнеры переиспользованы, новых не заведено.
    expect(result.count).toBe(2);
  });
});

describe("ContainerPool — строки, ушедшие из диапазона", () => {
  const locateIn =
    (keys: string[]) =>
    (key: string): number | undefined => {
      const index = keys.indexOf(key);

      return index === -1 ? undefined : index;
    };

  it("оставляет строку на месте, пока её контейнер никому не нужен", () => {
    const pool = new ContainerPool();
    const locate = locateIn(["a", "b", "c"]);

    pool.allocate([request(0, "a"), request(1, "b")], locate);
    const result = pool.allocate([request(1, "b")], locate);

    // Вернись палец назад — строка уже нарисована.
    expect(result.released).toEqual([]);
    expect(result.retained).toEqual(["a"]);
    expect(pool.getContainerByKey("a")).toBe(0);
  });

  it("под новую строку отдаёт самую дальнюю от диапазона", () => {
    const pool = new ContainerPool();
    const locate = locateIn(["a", "b", "c", "d"]);

    pool.allocate([request(0, "a"), request(1, "b"), request(2, "c")], locate);
    const result = pool.allocate([request(2, "c"), request(3, "d")], locate);

    expect(result.count).toBe(3);
    expect(pool.getContainerByKey("d")).toBe(0);
    expect(result.retained).toEqual(["b"]);
  });

  it("предпочитает строку того же типа, даже если она ближе", () => {
    const pool = new ContainerPool();
    const locate = locateIn(["photo", "text", "x", "photo2"]);

    pool.allocate(
      [request(0, "photo", "photo"), request(1, "text", "text")],
      locate,
    );
    pool.allocate([request(3, "photo2", "photo")], locate);

    expect(pool.getContainerByKey("photo2")).toBe(0);
    expect(pool.getContainerByKey("text")).toBe(1);
  });

  it("не держит строку, которой больше нет в данных", () => {
    const pool = new ContainerPool();

    pool.allocate([request(0, "a"), request(1, "b")], locateIn(["a", "b"]));
    const result = pool.allocate([request(0, "b")], locateIn(["b"]));

    expect(result.released).toEqual([0]);
    expect(pool.getContainerByKey("a")).toBeUndefined();
  });

  it("не держит строку вдали от диапазона", () => {
    // Позиция такой строки потребовала бы досчитать раскладку до неё на
    // каждом замере, а вернуться к ней одним движением всё равно нельзя.
    const pool = new ContainerPool();
    const locate = (key: string) => Number(key);

    pool.allocate([request(0, "0"), request(1, "1")], locate);
    const result = pool.allocate([request(5000, "5000")], locate);

    expect(result.retained).toEqual([]);
    expect(result.released).toHaveLength(2);
  });

  it("прилипавшую строку отпускает сразу", () => {
    const pool = new ContainerPool();
    const locate = locateIn(["a", "b"]);

    pool.allocate(
      [{ ...request(0, "a"), stickyEdge: "start" }, request(1, "b")],
      locate,
    );
    const result = pool.allocate([request(1, "b")], locate);

    expect(result.released).toEqual([0]);
  });
});

describe("ContainerPool — прилипающая строка", () => {
  const row = (index: number, stickyEdge: "start" | null = null) => ({
    index,
    key: `k${index}`,
    type: "",
    stickyEdge,
  });
  const locate = (key: string) => Number(key.slice(1));

  it("контейнер обычной строки не забирает: рамка у неё другая", () => {
    // Сменить рамку — пересоздать содержимое строки, вернувшейся в кадр.
    const pool = new ContainerPool();

    pool.allocate([row(0), row(1), row(2)], locate);

    const before = pool.getContainerByKey("k0");

    pool.allocate([row(1), row(2), row(3, "start")], locate);

    expect(pool.getContainerByKey("k0")).toBe(before);
    expect(pool.getContainerByKey("k3")).not.toBe(before);
  });

  it("после сброса прежние строки контейнеров не держат", () => {
    const pool = new ContainerPool();

    pool.allocate([row(0), row(1)], locate);
    pool.allocate([row(1)], locate);
    pool.reset();

    const { retained } = pool.allocate([row(5)], locate);

    expect(retained).toEqual([]);
    expect(pool.getContainerByKey("k0")).toBeUndefined();
  });

  it("далёкая дата диапазона не растягивает: строки рядом с ней отпускаются", () => {
    const pool = new ContainerPool();
    const page = (from: number) =>
      Array.from({ length: 5 }, (_, i) => row(from + i));

    pool.allocate(page(0), locate);
    pool.allocate([row(0, "start"), ...page(300)], locate);

    expect(pool.getContainerByKey("k2")).toBeUndefined();
  });
});
