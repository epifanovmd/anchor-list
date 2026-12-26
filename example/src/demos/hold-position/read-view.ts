import type { IAnchorListRef } from "@epifanovmd/anchor-list";

import type { IHoldView } from "./hold-view";

/** Снимок того, что на экране, — по ответам самого списка. */
export const readView = (list: IAnchorListRef, total: number): IHoldView => {
  const scroll = list.getScrollOffset();
  const { start, end } = list.getVisibleRange();
  const first = Math.max(0, start);
  const last = Math.max(first, end);
  let firstWhole = first;

  while (
    firstWhole < last &&
    (list.getPositionAtIndex(firstWhole) ?? scroll) < scroll
  ) {
    firstWhole++;
  }

  return { first, firstWhole, last, total };
};
