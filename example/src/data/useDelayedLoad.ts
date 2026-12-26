import { useCallback, useEffect, useMemo, useRef, useState } from "react";

/** Запрос страницы: идёт ли он и как его начать. */
export interface IDelayedLoad {
  isLoading: boolean;
  /** Начать; пока прошлый не ответил, повторный вызов ничего не делает. */
  load: () => void;
}

/**
 * «Сервер», отвечающий с задержкой.
 *
 * Флаг держит ref, а не состояние: список вправе позвать колбэк дважды до
 * рендера, и второй запрос принёс бы ту же страницу.
 */
export const useDelayedLoad = (
  onLoaded: () => void,
  delayMs: number,
): IDelayedLoad => {
  const [isLoading, setLoading] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const latest = useRef(onLoaded);

  useEffect(() => {
    latest.current = onLoaded;
  }, [onLoaded]);

  useEffect(
    () => () => {
      if (timer.current !== undefined) clearTimeout(timer.current);
    },
    [],
  );

  const load = useCallback(() => {
    if (timer.current !== undefined) return;

    setLoading(true);
    timer.current = setTimeout(() => {
      timer.current = undefined;
      setLoading(false);
      latest.current();
    }, delayMs);
  }, [delayMs]);

  return useMemo(() => ({ isLoading, load }), [isLoading, load]);
};
