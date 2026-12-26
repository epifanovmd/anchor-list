import { ListStore } from "../../../model";
import { MaintainScrollAtEnd } from "../maintain-scroll-at-end";
import type { IScrollAdapter } from "../scroll-adapter";

const createMaintain = (
  options: {
    enabled?: boolean;
    animated?: boolean;
    isTakenAway?: () => boolean;
  } = {},
) => {
  const store = new ListStore();
  /** Смещение скролла; меняется только когда список ведёт пользователь. */
  let offset = 0;
  const adapter: IScrollAdapter = {
    scrollToEnd: jest.fn(),
    scrollToOffset: jest.fn(),
    getOffset: () => offset,
  };
  /** Пользователь потянул список. */
  const drag = (to: number) => {
    offset = to;
  };
  const maintain = new MaintainScrollAtEnd({
    store,
    adapter: () => adapter,
    enabled: options.enabled ?? true,
    animated: options.animated ?? false,
    isTakenAway: options.isTakenAway,
  });

  store.set("isWithinMaintainScrollAtEndThreshold", true);

  return { store, adapter, maintain, drag };
};

/** Кадр в node не наступает сам. */
const nextFrame = () => jest.advanceTimersByTime(16);

describe("MaintainScrollAtEnd", () => {
  beforeEach(() => {
    jest.useFakeTimers();
    globalThis.requestAnimationFrame = (callback: FrameRequestCallback) =>
      setTimeout(() => callback(0), 16) as unknown as number;
    globalThis.cancelAnimationFrame = handle => clearTimeout(handle);
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it.each([
    ["удержание сдвинуло ленту к концу", 1268],
    ["отступ повёз её за схлопнувшимся полем", 976],
    ["контент стал короче, и смещение зажалось", 792],
  ])("%s — доезд не отменяется", (_, offset) => {
    // Всё это происходит в том же кадре, что и отправка. Прими список своё
    // движение за палец — доезд отменял бы сам себя.
    const { maintain, adapter, drag } = createMaintain();

    drag(1000);
    maintain.run();
    drag(offset);
    nextFrame();

    expect(adapter.scrollToEnd).toHaveBeenCalledTimes(1);
  });

  it("просит придержать ленту, пока ход не начался", () => {
    const { maintain, adapter } = createMaintain({ animated: true });

    adapter.holdEnd = jest.fn();
    maintain.run();

    expect(adapter.holdEnd).toHaveBeenCalledTimes(1);
  });

  it("молчит, пока проп не задан", () => {
    const { maintain, adapter } = createMaintain({ enabled: false });

    expect(maintain.run()).toBe(false);

    nextFrame();
    expect(adapter.scrollToEnd).not.toHaveBeenCalled();
  });

  it("молчит, когда пользователь далеко от конца", () => {
    const { store, maintain, adapter } = createMaintain();

    store.set("isWithinMaintainScrollAtEndThreshold", false);

    expect(maintain.run()).toBe(false);

    nextFrame();
    expect(adapter.scrollToEnd).not.toHaveBeenCalled();
  });

  it("скроллит к концу следующим кадром", () => {
    const { maintain, adapter } = createMaintain();

    expect(maintain.run()).toBe(true);
    // К этому моменту новый контент ещё не разложен: конец списка посчитан бы
    // по оценкам.
    expect(adapter.scrollToEnd).not.toHaveBeenCalled();
    expect(maintain.isActive()).toBe(true);

    nextFrame();

    expect(adapter.scrollToEnd).toHaveBeenCalledWith(false);
    expect(maintain.isActive()).toBe(false);
  });

  it("отменяется, если за кадр пользователь увёл список от конца", () => {
    let isTakenAway = false;
    const { maintain, adapter } = createMaintain({
      isTakenAway: () => isTakenAway,
    });

    maintain.run();
    isTakenAway = true;
    nextFrame();

    // Иначе ленту выдёргивает из-под пальца.
    expect(adapter.scrollToEnd).not.toHaveBeenCalled();
    expect(maintain.isActive()).toBe(false);
  });

  /**
   * Та самая жалоба: прилипание срабатывало ровно один раз, а дальше сообщение
   * добавлялось за вьюпорт — даже если вручную довести список до низа.
   *
   * Флаг «у конца» гасила сама добавленная строка: к моменту проверки она уже
   * посчитана в раскладке, и список формально не у конца. Проходили только
   * строки короче порога — в примере такая была ровно одна.
   */
  it("не отменяется от того, что добавленная строка сама увела от конца", () => {
    const { store, maintain, adapter } = createMaintain();

    // Пользователь был у конца, когда контент начал расти.
    maintain.run(true);
    // Новая строка выше порога: флаг погас, но смещение не изменилось.
    store.set("isWithinMaintainScrollAtEndThreshold", false);
    nextFrame();

    expect(adapter.scrollToEnd).toHaveBeenCalledTimes(1);
  });

  it("не запускается, когда пользователь и не был у конца", () => {
    const { maintain, adapter } = createMaintain();

    expect(maintain.run(false)).toBe(false);
    nextFrame();

    expect(adapter.scrollToEnd).not.toHaveBeenCalled();
  });

  it("копит повторные запросы в один отложенный", () => {
    const { maintain, adapter } = createMaintain();

    maintain.run();
    maintain.run();
    maintain.run();
    nextFrame();

    // Пачка сообщений не должна давать пачку конкурирующих скроллов.
    expect(adapter.scrollToEnd).toHaveBeenCalledTimes(1);
  });

  it("выполняет накопленный запрос после завершения текущего", () => {
    const { maintain, adapter } = createMaintain();

    maintain.run();
    nextFrame();
    expect(adapter.scrollToEnd).toHaveBeenCalledTimes(1);

    maintain.run();
    nextFrame();

    expect(adapter.scrollToEnd).toHaveBeenCalledTimes(2);
  });

  it("ждёт завершения анимированного прилипания", () => {
    const { maintain, adapter } = createMaintain({ animated: true });

    maintain.run();
    nextFrame();

    expect(adapter.scrollToEnd).toHaveBeenCalledWith(true);
    expect(maintain.isActive()).toBe(true);

    jest.advanceTimersByTime(500);
    expect(maintain.isActive()).toBe(false);
  });

  it("сбрасывает накопленный запрос, когда список взяли в руки", () => {
    const { maintain, adapter } = createMaintain({ animated: true });

    maintain.run();
    nextFrame();
    maintain.run();

    // Палец лёг на экран посреди доводки — второй раз не тянем. Смещением этот
    // случай не поймать: доводка двигает его сама.
    maintain.cancel();
    jest.advanceTimersByTime(500);
    nextFrame();

    expect(adapter.scrollToEnd).toHaveBeenCalledTimes(1);
  });

  it("выполняет накопленный запрос, если список не трогали", () => {
    const { maintain, adapter } = createMaintain({ animated: true });

    maintain.run();
    nextFrame();
    // Пока шла доводка, пришло ещё одно сообщение.
    maintain.run(true);

    jest.advanceTimersByTime(500);
    nextFrame();

    expect(adapter.scrollToEnd).toHaveBeenCalledTimes(2);
  });

  it("отменяет отложенный скролл при размонтировании", () => {
    const { maintain, adapter } = createMaintain();

    maintain.run();
    (maintain as unknown as { dispose: () => void }).dispose();
    nextFrame();

    expect(adapter.scrollToEnd).not.toHaveBeenCalled();
    expect(maintain.isActive()).toBe(false);
  });
});

describe("MaintainScrollAtEnd — сообщения чаще доездов", () => {
  beforeEach(() => {
    jest.useFakeTimers();
    globalThis.requestAnimationFrame = (callback: FrameRequestCallback) =>
      setTimeout(() => callback(0), 16) as unknown as number;
    globalThis.cancelAnimationFrame = handle => clearTimeout(handle);
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it("новое посреди доезда его перенацеливает, а не отменяет", () => {
    // Во время доезда ленту двигает он сам: смещение и «у конца ли» в этот
    // момент о намерениях пользователя ничего не говорят.
    const isTakenAway = jest.fn(() => false);
    const { adapter, maintain, store } = createMaintain({
      animated: true,
      isTakenAway,
    });

    maintain.run();
    expect(maintain.isTravelling()).toBe(false);
    nextFrame();
    expect(maintain.isTravelling()).toBe(true);

    isTakenAway.mockReturnValue(true);
    store.set("isWithinMaintainScrollAtEndThreshold", false);
    maintain.run();
    // Ждёт кадра, но лента всё ещё едет.
    expect(maintain.isTravelling()).toBe(true);
    nextFrame();

    expect(adapter.scrollToEnd).toHaveBeenCalledTimes(2);
  });

  it("следующий, уже не посреди доезда, жесту уступает", () => {
    const isTakenAway = jest.fn(() => false);
    const { adapter, maintain } = createMaintain({
      animated: true,
      isTakenAway,
    });

    maintain.run();
    nextFrame();
    maintain.run();
    nextFrame();
    jest.advanceTimersByTime(2000);
    isTakenAway.mockReturnValue(true);
    maintain.run();
    nextFrame();

    expect(adapter.scrollToEnd).toHaveBeenCalledTimes(2);
  });

  it("палец посреди доезда: он кончился и для тех, кто спрашивает", () => {
    const { maintain } = createMaintain({ animated: true });

    maintain.run();
    nextFrame();
    maintain.run();
    maintain.cancel();

    expect(maintain.isTravelling()).toBe(false);
    expect(maintain.isActive()).toBe(false);
  });

  it("замеры не приходят — ждёт недолго и всё равно едет", () => {
    const { adapter, maintain, store } = createMaintain();

    maintain.setOptions({
      adapter: () => adapter,
      animated: false,
      enabled: true,
      isLayoutPending: () => true,
      store,
    });
    maintain.run();
    for (let i = 0; i < 3; i++) nextFrame();
    expect(adapter.scrollToEnd).not.toHaveBeenCalled();
    for (let i = 0; i < 40; i++) nextFrame();

    expect(adapter.scrollToEnd).toHaveBeenCalledTimes(1);
  });

  it("мгновенному доезду придерживать ленту незачем", () => {
    const { adapter, maintain } = createMaintain();

    adapter.holdEnd = jest.fn();
    maintain.run();

    expect(adapter.holdEnd).not.toHaveBeenCalled();
  });
});
