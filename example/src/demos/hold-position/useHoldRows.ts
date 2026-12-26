import { useCallback, useMemo, useRef, useState } from "react";

import type { HoldOperation, IHoldRange } from "./hold-operations";
import { applyOperation, getUsedSeqs } from "./hold-operations";
import type { IHoldRow } from "./hold-rows";
import { createHoldRows } from "./hold-rows";

/** Номера новых строк: ключи не должны совпасть ни с одной прежней. */
const FIRST_NEW_SEQ = 100000;

export interface IHoldRows {
  rows: readonly IHoldRow[];
  /** Чем станут данные после операции — не меняя их. */
  preview: (operation: HoldOperation, range: IHoldRange) => IHoldRow[];
  apply: (operation: HoldOperation, range: IHoldRange) => void;
  change: (key: string, update: (row: IHoldRow) => IHoldRow) => void;
  remove: (key: string) => void;
}

/** Данные стенда и операции над ними. */
export const useHoldRows = (historyLength: number): IHoldRows => {
  const [rows, setRows] = useState<readonly IHoldRow[]>(() =>
    createHoldRows(0, historyLength),
  );
  const nextSeq = useRef(FIRST_NEW_SEQ);

  const preview = useCallback<IHoldRows["preview"]>(
    (operation, range) =>
      applyOperation(rows, operation, range, nextSeq.current),
    [rows],
  );
  const apply = useCallback<IHoldRows["apply"]>((operation, range) => {
    const seq = nextSeq.current;

    nextSeq.current += getUsedSeqs(range.count);
    setRows(current => applyOperation(current, operation, range, seq));
  }, []);
  const change = useCallback<IHoldRows["change"]>(
    (key, update) =>
      setRows(current =>
        current.map(row => (row.key === key ? update(row) : row)),
      ),
    [],
  );
  const remove = useCallback(
    (key: string) => setRows(current => current.filter(row => row.key !== key)),
    [],
  );

  return useMemo(
    () => ({ rows, preview, apply, change, remove }),
    [rows, preview, apply, change, remove],
  );
};
