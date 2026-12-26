/** Откуда взялась строка: по цвету видно, что изменила последняя операция. */
export type HoldRowOrigin = "history" | "inserted" | "edited";

/** Строка стенда: её высота задана данными, ошибки раскладки видно глазом. */
export interface IHoldRow {
  key: string;
  seq: number;
  height: number;
  origin: HoldRowOrigin;
}

const HEIGHTS = [56, 84, 120, 68, 160, 92];
const GROWN_BY = 140;
const MIN_HEIGHT = 44;

/** Высота берётся от номера: прогоны сравнимы между собой. */
const heightOf = (seq: number): number => HEIGHTS[seq % HEIGHTS.length]!;

export const createHoldRow = (
  seq: number,
  origin: HoldRowOrigin = "history",
): IHoldRow => ({ key: `r${seq}`, seq, height: heightOf(seq), origin });

export const createHoldRows = (
  from: number,
  count: number,
  origin?: HoldRowOrigin,
): IHoldRow[] =>
  Array.from({ length: count }, (_, index) =>
    createHoldRow(from + index, origin),
  );

export const growRow = (row: IHoldRow): IHoldRow => ({
  ...row,
  height: row.height + GROWN_BY,
  origin: "edited",
});

export const shrinkRow = (row: IHoldRow): IHoldRow => ({
  ...row,
  height: MIN_HEIGHT,
  origin: "edited",
});

/** Растянуть строку или вернуть ей исходную высоту. */
export const toggleHeight = (row: IHoldRow): IHoldRow =>
  row.height === heightOf(row.seq)
    ? growRow(row)
    : { ...row, height: heightOf(row.seq), origin: "edited" };

export const holdRowKey = (row: IHoldRow): string => row.key;

export const holdRowHeight = (row: IHoldRow): number => row.height;
