import { useCallback, useState } from "react";

import { useDelayedLoad } from "./useDelayedLoad";

/** Загруженный кусок данных: `[from, to)`. */
export interface IRange {
  from: number;
  to: number;
}

interface IPagedRangeOptions {
  initial: IRange;
  pageSize: number;
  delayMs: number;
}

export interface IPagedRange {
  range: IRange;
  isLoadingStart: boolean;
  isLoadingEnd: boolean;
  loadStart: () => void;
  loadEnd: () => void;
}

/** Кусок данных, растущий страницами в обе стороны. */
export const usePagedRange = ({
  initial,
  pageSize,
  delayMs,
}: IPagedRangeOptions): IPagedRange => {
  const [range, setRange] = useState(initial);

  const start = useDelayedLoad(
    () =>
      setRange(current => ({
        ...current,
        from: Math.max(0, current.from - pageSize),
      })),
    delayMs,
  );
  const end = useDelayedLoad(
    () => setRange(current => ({ ...current, to: current.to + pageSize })),
    delayMs,
  );

  const { load } = start;
  const loadStart = useCallback(() => {
    if (range.from > 0) load();
  }, [range.from, load]);

  return {
    range,
    isLoadingStart: start.isLoading,
    isLoadingEnd: end.isLoading,
    loadStart,
    loadEnd: end.load,
  };
};
