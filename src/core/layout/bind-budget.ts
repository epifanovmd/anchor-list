import type { IContainerRequest } from "../../model";

/**
 * Сколько времени отдавать новым строкам запаса за один проход, мс.
 *
 * Половина кадра: вторая остаётся на сам проход, замеры и нативное
 * монтирование — вместе они обязаны уложиться до следующего кадра.
 */
const BIND_BUDGET_MS = 8;

/** Меньше стольких строк запаса за проход не раскладывается. */
const MIN_NEW_ROWS = 2;

/** С каким весом новый замер входит в цену строки. */
const COST_SMOOTHING = 0.3;

/**
 * Цена строки и предел новых строк на проход.
 *
 * Зачем нужен: на разгоне запас по скорости вырастает за один проход на полтора
 * экрана, и React получает десяток-другой новых строк разом. Рендер идёт одним
 * куском: пока не готова последняя строка запаса, на экран не попадает и
 * первая — та, до которой скролл уже доехал. На тяжёлых строках это несколько
 * кадров пустоты в самом начале броска.
 *
 * Какую проблему решает: запас набирается частями, по стольку строк, сколько
 * успевает к кадру. Предел считается из измеренной цены строки, а не задан
 * числом: на лёгких строках он выше любого запаса, и дробить нечего.
 */
export class BindBudget {
  private readonly now: () => number;
  /** Сглаженная цена одной новой строки, мс; undefined — ещё не мерилась. */
  private rowCost: number | undefined;
  private bindAt = 0;
  private rows = 0;
  private committedAt = 0;

  constructor(now: () => number) {
    this.now = now;
  }

  /** Раздача отдала React столько новых строк. */
  onBind(rows: number): void {
    this.settle();

    if (rows === 0) return;

    this.bindAt = this.now();
    this.rows = rows;
  }

  /** Строка закоммичена: последняя из пачки и задаёт её время. */
  onCommit(): void {
    if (this.rows > 0) this.committedAt = this.now();
  }

  /** Сколько новых строк запаса успеет к кадру; Infinity — цена неизвестна. */
  getLimit(): number {
    this.settle();

    return this.rowCost === undefined
      ? Infinity
      : Math.max(MIN_NEW_ROWS, Math.floor(BIND_BUDGET_MS / this.rowCost));
  }

  /** Закрыть прошлую пачку: её коммит уже прошёл. */
  private settle(): void {
    if (this.rows === 0 || this.committedAt <= this.bindAt) return;

    const cost = (this.committedAt - this.bindAt) / this.rows;

    this.rowCost =
      this.rowCost === undefined
        ? cost
        : this.rowCost * (1 - COST_SMOOTHING) + cost * COST_SMOOTHING;
    this.rows = 0;
  }
}

/** Из чего выбираются строки прохода. */
export interface ILimitRequestsParams {
  requests: IContainerRequest[];
  /** Видимый диапазон: его строки раскладываются все. */
  start: number;
  end: number;
  /** Границы запаса; строки за ними запрошены по другой причине и нужны все. */
  startBuffered: number;
  endBuffered: number;
  /** Направление скролла: +1 к концу списка, -1 к началу, 0 — стоит. */
  direction: number;
  limit: number;
  /** Строка уже стоит в контейнере — рисовать её заново не нужно. */
  isBound: (key: string) => boolean;
  /** Строку нельзя отложить, даже если она в запасе. */
  isRequired: (request: IContainerRequest) => boolean;
}

/**
 * Отложить строки запаса, не помещающиеся в проход.
 *
 * Ближние к кадру остаются, причём по ходу движения — раньше, чем позади: до
 * них скролл доедет первыми. Порядок запросов не меняется.
 *
 * @returns тот же массив, если откладывать нечего.
 */
export const limitNewRequests = ({
  requests,
  start,
  end,
  startBuffered,
  endBuffered,
  direction,
  limit,
  isBound,
  isRequired,
}: ILimitRequestsParams): IContainerRequest[] => {
  if (limit === Infinity) return requests;

  const optional: { index: number; order: number }[] = [];
  let spent = 0;

  for (const request of requests) {
    if (isBound(request.key)) continue;

    const { index } = request;
    const isOptional =
      index >= startBuffered &&
      index <= endBuffered &&
      (index < start || index > end) &&
      !isRequired(request);

    if (!isOptional) {
      spent++;
      continue;
    }

    const ahead = index > end;
    const distance = ahead ? index - end : start - index;
    const behind = direction !== 0 && ahead !== direction > 0;

    optional.push({
      index,
      order: behind ? distance + requests.length : distance,
    });
  }

  const room = Math.max(MIN_NEW_ROWS, limit - spent);

  if (optional.length <= room) return requests;

  optional.sort((a, b) => a.order - b.order);

  const postponed = new Set(optional.slice(room).map(({ index }) => index));

  return requests.filter(({ index }) => !postponed.has(index));
};
