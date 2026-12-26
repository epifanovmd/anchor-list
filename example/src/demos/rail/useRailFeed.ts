import { useMemo } from "react";

import type { IPagedRange, IRailFeed } from "../../data";
import {
  createCards,
  RAIL_SPINNERS,
  usePagedRange,
  withMonthMarkers,
} from "../../data";

const INITIAL = { from: 480, to: 528 };
const PAGE_SIZE = 16;
const LOAD_DELAY_MS = 700;

export interface IPagedRailFeed
  extends IRailFeed, Pick<IPagedRange, "loadStart" | "loadEnd" | "range"> {
  isLoading: boolean;
}

/** Лента, растущая с обоих концов, со спиннерами на время загрузки. */
export const useRailFeed = (): IPagedRailFeed => {
  const { range, isLoadingStart, isLoadingEnd, loadStart, loadEnd } =
    usePagedRange({
      delayMs: LOAD_DELAY_MS,
      initial: INITIAL,
      pageSize: PAGE_SIZE,
    });
  const feed = useMemo(
    () => withMonthMarkers(createCards(range.from, range.to)),
    [range],
  );

  return useMemo(() => {
    // Прилипание адресует строки индексами, а спиннер слева сдвигает все.
    const shift = isLoadingStart ? 1 : 0;
    const move = (indices: number[]) => indices.map(index => index + shift);

    return {
      rows: [
        ...(isLoadingStart ? [RAIL_SPINNERS.start] : []),
        ...feed.rows,
        ...(isLoadingEnd ? [RAIL_SPINNERS.end] : []),
      ],
      monthIndices: move(feed.monthIndices),
      tagIndices: move(feed.tagIndices),
      groupStarts: move(feed.groupStarts),
      isLoading: isLoadingStart || isLoadingEnd,
      loadStart,
      loadEnd,
      range,
    };
  }, [feed, isLoadingStart, isLoadingEnd, loadStart, loadEnd, range]);
};
