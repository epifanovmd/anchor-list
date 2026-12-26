import type { FC } from "react";
import { memo } from "react";

import type { ChatRowData } from "../../data";
import { ChatRow } from "../../rows";

interface IHeavyRowProps {
  row: ChatRowData;
  /** Сколько занимает рендер, мс. */
  costMs: number;
}

/** Занять поток, как это сделала бы сложная строка. */
const burn = (ms: number): void => {
  const until = performance.now() + ms;

  while (performance.now() < until);
};

/** Строка с заданной ценой рендера. */
export const HeavyRow: FC<IHeavyRowProps> = memo(({ row, costMs }) => {
  if (costMs > 0) burn(costMs);

  return <ChatRow row={row} />;
});

HeavyRow.displayName = "HeavyRow";
