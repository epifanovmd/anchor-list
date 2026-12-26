import type { IAnchorListPerfReport } from "@epifanovmd/anchor-list";
import { anchorListPerf } from "@epifanovmd/anchor-list";
import { useCallback, useEffect, useState } from "react";

export interface IPerfNumbers {
  /** Последнее окно, в котором список что-то делал. */
  window: IAnchorListPerfReport;
  /** Всё с открытия стенда: редкое событие не должно исчезать через секунду. */
  session: IAnchorListPerfReport;
}

export interface IPerfSession {
  numbers: IPerfNumbers | undefined;
  /** Начать счёт заново. */
  restart: () => void;
}

/** Замер, пока открыт стенд: числа — на экран, полный отчёт — в консоль. */
export const usePerfSession = (
  label: string,
  isEnabled: boolean,
): IPerfSession => {
  const [numbers, setNumbers] = useState<IPerfNumbers | undefined>(undefined);

  const restart = useCallback(() => {
    anchorListPerf.start(label);
    setNumbers(undefined);
  }, [label]);

  useEffect(() => {
    if (!isEnabled) return;

    anchorListPerf.setSink((report, text) => {
      console.log(text);
      setNumbers({ session: anchorListPerf.getSnapshot(), window: report });
    });
    anchorListPerf.start(label);

    return () => {
      // Сначала получатель: итог остановленной сессии на экран уже не нужен.
      anchorListPerf.setSink();
      anchorListPerf.stop();
      setNumbers(undefined);
    };
  }, [label, isEnabled]);

  return { numbers, restart };
};
