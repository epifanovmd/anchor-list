import type { IAnchorListRef } from "@epifanovmd/anchor-list";
import type { RefObject } from "react";
import { useCallback, useEffect, useState } from "react";

/** Направление автопрокрутки; `undefined` — стоит. */
export type AutoScrollDirection = "up" | "down" | undefined;

export interface IAutoScroll {
  direction: AutoScrollDirection;
  toggle: (direction: "up" | "down") => void;
  stop: () => void;
}

/** Ровная прокрутка без рук: прогоны сравнимы между собой. */
export const useAutoScroll = (
  listRef: RefObject<IAnchorListRef | null>,
  screensPerSecond: number,
): IAutoScroll => {
  const [direction, setDirection] = useState<AutoScrollDirection>(undefined);

  useEffect(() => {
    const list = listRef.current;

    if (!direction || !list) return;

    const sign = direction === "down" ? 1 : -1;
    let offset = list.getScrollOffset();
    let previous = performance.now();
    let frame = requestAnimationFrame(function step(now) {
      const speed = (list.getScrollLength() * screensPerSecond) / 1000;
      const max = list.getContentSize() - list.getScrollLength();

      offset = Math.min(
        max,
        Math.max(0, offset + sign * speed * (now - previous)),
      );
      previous = now;
      list.scrollToOffset({ offset });
      frame = requestAnimationFrame(step);
    });

    return () => cancelAnimationFrame(frame);
  }, [direction, listRef, screensPerSecond]);

  const toggle = useCallback(
    (next: "up" | "down") =>
      setDirection(current => (current === next ? undefined : next)),
    [],
  );
  const stop = useCallback(() => setDirection(undefined), []);

  return { direction, toggle, stop };
};
