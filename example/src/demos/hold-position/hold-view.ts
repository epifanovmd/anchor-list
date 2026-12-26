import type { IHoldRow } from "./hold-rows";

/** Что сейчас на экране; индексы — по данным до изменения. */
export interface IHoldView {
  /** Первая видимая строка, пусть и частью. */
  first: number;
  /** Первая, лежащая ниже кромки целиком: за неё и держится список. */
  firstWhole: number;
  last: number;
  total: number;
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
): string | undefined => {
  const survived = new Set(after.map(({ key }) => key));

  if (isHeldAtEnd) {
    const key = before[last]?.key;

    return key !== undefined && survived.has(key) ? key : undefined;
  }

  return before.slice(firstWhole, last + 1).find(({ key }) => survived.has(key))
    ?.key;
};
