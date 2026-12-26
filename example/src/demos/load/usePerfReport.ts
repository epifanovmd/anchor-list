import type { IAnchorListPerfReport } from "@epifanovmd/anchor-list";
import { anchorListPerf } from "@epifanovmd/anchor-list";
import { useCallback, useEffect, useState } from "react";

export interface IPerfReport {
  /** Последнее окно, в котором список двигался. */
  report: IAnchorListPerfReport | undefined;
  /** Начать счёт заново. */
  restart: () => void;
}

const SESSION = "нагрузка";

/** Отчёт замера на экран — и, как обычно, в консоль. */
export const usePerfReport = (): IPerfReport => {
  const [report, setReport] = useState<IAnchorListPerfReport | undefined>(
    undefined,
  );

  const restart = useCallback(() => {
    setReport(undefined);
    anchorListPerf.start(SESSION);
  }, []);

  useEffect(() => {
    anchorListPerf.setSink((next, text) => {
      setReport(next);
      console.log(text);
    });
    anchorListPerf.start(SESSION);

    return () => {
      anchorListPerf.setSink((_, text) => console.log(text));
      anchorListPerf.stop();
    };
  }, []);

  return { report, restart };
};
