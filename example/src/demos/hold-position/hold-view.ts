import type { IHoldRow } from "./hold-rows";
import type { RowEdge } from "./row-registry";

/** Что сейчас на экране; индексы — по данным до изменения. */
export interface IHoldView {
  /** Первая видимая строка, пусть и частью. */
  first: number;
  /** Первая, лежащая ниже кромки целиком: за неё и держится список. */
  firstWhole: number;
  last: number;
  total: number;
}

/** Строка, за которой наблюдают, и её край, который обязан стоять. */
export interface IWitnessTarget {
  key: string;
  edge: RowEdge;
}

/**
 * Строка, которая обязана остаться на месте.
 *
 * У конца ленты список держит низ, и удали последнюю видимую — стоять там
 * некому: остальные законно опускаются. В прочих местах держится верх, и строку,
 * не пережившую изменение, сменяет следующая.
 */
export const pickWitness = (
  before: readonly IHoldRow[],
  after: readonly IHoldRow[],
  { firstWhole, last }: IHoldView,
  isHeldAtEnd: boolean,
): IWitnessTarget | undefined => {
  const survived = new Set(after.map(({ key }) => key));

  if (isHeldAtEnd) {
    const key = before[last]?.key;

    return key !== undefined && survived.has(key)
      ? { key, edge: "bottom" }
      : undefined;
  }

  const row = before
    .slice(firstWhole, last + 1)
    .find(({ key }) => survived.has(key));

  return row && { key: row.key, edge: "top" };
};
