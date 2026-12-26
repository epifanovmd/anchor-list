import type { IHoldRow } from "./hold-rows";
import { createHoldRows, growRow, shrinkRow } from "./hold-rows";
import type { IHoldView } from "./hold-view";

/** Где относительно экрана вносится изменение. */
export type HoldPlace =
  "start" | "above" | "top" | "middle" | "bottom" | "below" | "end";

/** Что происходит с данными; составные приходят одним обновлением. */
export type HoldOperation =
  | "insert"
  | "remove"
  | "grow"
  | "shrink"
  | "replace"
  | "edit-remove"
  | "insert-grow"
  | "both-sides";

/** Строки, которых касается операция. */
export interface IHoldRange {
  at: number;
  count: number;
}

interface IResolveRangeParams {
  view: IHoldView;
  place: HoldPlace;
  count: number;
  /** Вставке нужна точка между строками, остальным — сами строки. */
  isInsertion: boolean;
}

/** Операции, у которых место — точка, а не строки. */
export const isInsertion = (operation: HoldOperation): boolean =>
  operation === "insert" || operation === "insert-grow";

/** Перевод места на экране в индексы данных. */
export const resolveRange = ({
  view: { first, firstWhole, last, total },
  place,
  count,
  isInsertion: isPoint,
}: IResolveRangeParams): IHoldRange => {
  // Правка «выше» и «в конце» берёт строки, примыкающие к своей границе снизу.
  const back = isPoint ? 0 : count;
  const starts: Record<HoldPlace, number> = {
    start: 0,
    above: first - back,
    top: firstWhole,
    middle: Math.floor((first + last) / 2),
    bottom: last,
    below: last + 1,
    end: total - back,
  };
  const at = Math.max(0, starts[place]);

  if (isPoint) return { at: Math.min(at, total), count };

  // Строк выше экрана может не хватить: видимые при этом не трогаются.
  const limit = place === "above" ? first : total;

  return { at, count: Math.max(0, Math.min(count, limit - at)) };
};

type Apply = (
  rows: readonly IHoldRow[],
  range: IHoldRange,
  nextSeq: number,
) => IHoldRow[];

/** Заменить `removed` строк, начиная с `at`, на `added`. */
const splice = (
  rows: readonly IHoldRow[],
  at: number,
  removed: number,
  added: readonly IHoldRow[] = [],
): IHoldRow[] => [...rows.slice(0, at), ...added, ...rows.slice(at + removed)];

const mapRange = (
  rows: readonly IHoldRow[],
  { at, count }: IHoldRange,
  change: (row: IHoldRow) => IHoldRow,
): IHoldRow[] =>
  rows.map((row, index) =>
    index >= at && index < at + count ? change(row) : row,
  );

const OPERATIONS: Record<HoldOperation, Apply> = {
  insert: (rows, { at, count }, seq) =>
    splice(rows, at, 0, createHoldRows(seq, count, "inserted")),
  remove: (rows, { at, count }) => splice(rows, at, count),
  grow: (rows, range) => mapRange(rows, range, growRow),
  shrink: (rows, range) => mapRange(rows, range, shrinkRow),
  replace: (rows, { at, count }, seq) =>
    splice(rows, at, count, createHoldRows(seq, count, "inserted")),
  "edit-remove": (rows, { at, count }) =>
    mapRange(splice(rows, at, count), { at, count: 1 }, growRow),
  "insert-grow": (rows, { at, count }, seq) =>
    splice(
      mapRange(rows, { at, count: 1 }, growRow),
      at,
      0,
      createHoldRows(seq, count, "inserted"),
    ),
  "both-sides": (rows, { count }, seq) => [
    ...createHoldRows(seq, count, "inserted"),
    ...rows,
    ...createHoldRows(seq + count, count, "inserted"),
  ],
};

/** Сколько номеров операция может занять: ключи обязаны не повторяться. */
export const getUsedSeqs = (count: number): number => count * 2;

export const applyOperation = (
  rows: readonly IHoldRow[],
  operation: HoldOperation,
  range: IHoldRange,
  nextSeq: number,
): IHoldRow[] => OPERATIONS[operation](rows, range, nextSeq);
