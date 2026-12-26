import { ListMetrics } from "../../../model";
import { ContentSize } from "../content-size";

const createContentSize = () => {
  const metrics = new ListMetrics({ estimatedItemSize: 100 });
  const keys = Array.from({ length: 10 }, (_, index) => `k${index}`);
  const state = { flushPending: false };

  metrics.setItems(
    keys,
    keys.map(() => ""),
  );
  // Размеры объявлены: раскладка не зависит от среднего по типу.
  for (const key of keys) metrics.setFixedSize(key, 100);

  const contentSize = new ContentSize({
    metrics,
    isFlushPending: () => state.flushPending,
  });

  return { metrics, contentSize, state };
};

describe("ContentSize", () => {
  it("до замера считает контент суммой элементов", () => {
    const { contentSize } = createContentSize();

    expect(contentSize.get()).toBe(1000);
  });

  it("запоминает вклад шапки и подвала", () => {
    const { contentSize } = createContentSize();

    // Сумма элементов 1000, замер 1140 — 140 приходится на шапку и подвал.
    contentSize.setMeasured(1140);

    expect(contentSize.get()).toBe(1140);
  });

  it("держит отступ между обновлениями данных", () => {
    const { metrics, contentSize } = createContentSize();

    contentSize.setMeasured(1140);
    metrics.setFixedSize("k0", 300);

    // Отступ меняется куда реже самих элементов.
    expect(contentSize.get()).toBe(1340);
  });

  it("игнорирует замер, пока пересчёт раскладки отложен", () => {
    const { contentSize, state } = createContentSize();

    contentSize.setMeasured(1140);
    state.flushPending = true;
    // Замер сделан по старой сумме элементов: разница ушла бы в отступ.
    contentSize.setMeasured(2000);

    expect(contentSize.get()).toBe(1140);
  });

  it("отбрасывает замер ниже суммы элементов", () => {
    const { contentSize } = createContentSize();

    contentSize.setMeasured(1140);
    // Контент не может быть ниже своих элементов: замер отстал от раскладки.
    contentSize.setMeasured(800);

    expect(contentSize.get()).toBe(1140);
  });

  it("принимает нулевой отступ", () => {
    const { contentSize } = createContentSize();

    contentSize.setMeasured(1140);
    contentSize.setMeasured(1000);

    expect(contentSize.get()).toBe(1000);
  });

  it("применяет замер, пришедший во время отложенного пересчёта, после него", () => {
    const { contentSize, state } = createContentSize();

    state.flushPending = true;
    contentSize.setMeasured(1140);
    // Нативный слой больше ничего не пришлёт: высота не меняется. Если замер
    // потерять, список так и не узнает, что контент измерен.
    expect(contentSize.hasMeasured()).toBe(false);

    state.flushPending = false;
    contentSize.applyDeferred();

    expect(contentSize.hasMeasured()).toBe(true);
    expect(contentSize.get()).toBe(1140);
  });

  it("принимает замер, округлённый нативным слоем чуть ниже суммы элементов", () => {
    const { metrics, contentSize } = createContentSize();

    metrics.setFixedSize("k0", 100.2);
    // Сумма 1000.2, а нативный слой рисует на целых пикселях и отдаёт 1000.
    // Отбросить его как «отставший» значит никогда не узнать, что контент
    // измерен: другого замера не будет, высота больше не меняется.
    contentSize.setMeasured(1000);

    expect(contentSize.hasMeasured()).toBe(true);
    expect(contentSize.get()).toBeCloseTo(1000.2, 6);
  });

  it("по-прежнему отбрасывает замер, заметно отставший от суммы", () => {
    const { contentSize } = createContentSize();

    contentSize.setMeasured(900);

    expect(contentSize.hasMeasured()).toBe(false);
  });

  it("опоздавший замер прошлой раскладки отступ не меняет", () => {
    // Сообщение у конца чата: строка измерилась, а нативный слой прислал высоту
    // ещё без неё. Сверенный с новой суммой, замер съедал отступ на высоту
    // строки — и лента, доехав до «конца», вставала на столько же выше.
    const { metrics, contentSize, state } = createContentSize();

    contentSize.onPublished(1000);
    contentSize.setMeasured(1140);

    state.flushPending = true;
    metrics.setFixedSize("k0", 148);
    contentSize.setMeasured(1140);
    state.flushPending = false;
    contentSize.onPublished(1048);
    contentSize.applyDeferred();

    expect(contentSize.get()).toBe(1188);
  });

  it("сменившийся отступ по-прежнему принимается", () => {
    const { contentSize } = createContentSize();

    contentSize.onPublished(1000);
    contentSize.setMeasured(1140);
    // Подвал вырос: высоты, посчитанной с прежним отступом, такой не было.
    contentSize.setMeasured(1200);

    expect(contentSize.get()).toBe(1200);
  });
});

describe("ContentSize — опоздавшие замеры", () => {
  it("узнаёт высоту любой из последних раскладок, но не древнюю", () => {
    const { metrics, contentSize } = createContentSize();

    contentSize.setMeasured(1140);
    contentSize.onPublished(1000);
    // Повтор той же высоты истории не вытесняет.
    for (let i = 0; i < 20; i++) contentSize.onPublished(1000);
    metrics.setFixedSize("k0", 300);
    contentSize.onPublished(1200);

    // Замер прошлой раскладки: принятый, он съел бы место под строками.
    contentSize.setMeasured(1140);
    expect(contentSize.get()).toBe(1340);

    for (let i = 1; i <= 20; i++) contentSize.onPublished(1200 + i);
    contentSize.onPublished(1200);
    metrics.setFixedSize("k0", 100);
    contentSize.setMeasured(1100);
    expect(contentSize.get()).toBe(1100);
  });

  it("опоздавший замер отменяет отложенный: он новее", () => {
    const { contentSize, state } = createContentSize();

    contentSize.setMeasured(1140);
    contentSize.onPublished(1000);
    state.flushPending = true;
    contentSize.setMeasured(1500);
    contentSize.setMeasured(1140);
    state.flushPending = false;

    expect(contentSize.applyDeferred()).toBe(false);
    expect(contentSize.get()).toBe(1140);
  });
});
