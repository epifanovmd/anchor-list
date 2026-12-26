import { useCallback, useEffect, useRef, useState } from "react";

import type { HoldOperation, HoldPlace } from "./hold-operations";

/** Пауза между операциями: наблюдение за строкой успевает закончиться. */
const STEP_MS = 1100;

/** Операции серии по кругу: вставки и удаления уравновешены. */
const STEPS: readonly (readonly [HoldOperation, HoldPlace])[] = [
  ["insert", "above"],
  ["grow", "middle"],
  ["remove", "above"],
  ["insert", "middle"],
  ["shrink", "above"],
  ["edit-remove", "bottom"],
  ["both-sides", "start"],
  ["replace", "above"],
  ["insert-grow", "top"],
  ["remove", "middle"],
];

export interface ISeries {
  isRunning: boolean;
  toggle: () => void;
}

/** Операции одна за другой без рук. */
export const useSeries = (
  run: (operation: HoldOperation, place: HoldPlace) => void,
): ISeries => {
  const [isRunning, setRunning] = useState(false);
  const latest = useRef(run);

  useEffect(() => {
    latest.current = run;
  }, [run]);

  useEffect(() => {
    if (!isRunning) return;

    let step = 0;
    const timer = setInterval(() => {
      latest.current(...STEPS[step++ % STEPS.length]!);
    }, STEP_MS);

    return () => clearInterval(timer);
  }, [isRunning]);

  const toggle = useCallback(() => setRunning(value => !value), []);

  return { isRunning, toggle };
};
