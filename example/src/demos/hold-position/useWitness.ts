import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import type { IWitnessTarget } from "./hold-view";
import type { RowRegistry } from "./row-registry";

/** Чаще не нужно: рывок в один кадр виден записью экрана, а не замером. */
const SAMPLE_MS = 50;
/** Дольше самого долгого движения: смены размера и доезда к концу. */
const OBSERVE_MS = 800;

/** Что стало со строкой, которая обязана была стоять. */
export interface IWitnessReport {
  key: string;
  /** Насколько строка сместилась в итоге, pt. */
  shift: number;
  /** Насколько она отходила по дороге, pt. */
  peak: number;
}

export interface IWitness {
  /** Строка, за которой наблюдают; она выделена в списке. */
  key: string | undefined;
  report: IWitnessReport | undefined;
  /** Запомнить место строки, внести изменение и следить за ней. */
  watch: (
    target: IWitnessTarget | undefined,
    change: () => void,
  ) => Promise<void>;
  /** Ленту взяли в руки: движение строки больше ни о чём не говорит. */
  cancel: () => void;
}

const wait = (ms: number) =>
  new Promise<void>(resolve => setTimeout(resolve, ms));

/** Наблюдение за местом строки на экране. */
export const useWitness = (registry: RowRegistry): IWitness => {
  const [key, setKey] = useState<string | undefined>(undefined);
  const [report, setReport] = useState<IWitnessReport | undefined>(undefined);
  /** Номер наблюдения: новое или отменённое делает прежнее чужим. */
  const session = useRef(0);

  const cancel = useCallback(() => {
    session.current++;
  }, []);

  useEffect(() => cancel, [cancel]);

  const watch = useCallback<IWitness["watch"]>(
    async (target, change) => {
      const current = ++session.current;
      const isActual = () => session.current === current;

      setKey(target?.key);
      setReport(undefined);

      const measure = async () =>
        target && registry.measure(target.key, target.edge);
      const before = await measure();

      change();
      if (target === undefined || before === undefined) return;

      let shift = 0;
      let peak = 0;

      for (let spent = 0; spent < OBSERVE_MS; spent += SAMPLE_MS) {
        await wait(SAMPLE_MS);
        if (!isActual()) return;

        const place = await measure();

        if (place === undefined) return;

        const previous = shift;

        shift = place - before;
        // Android обновляет место строки и смещение ленты в разных кадрах, и
        // вопрос, попавший между ними, отвечает невпопад. Настоящее отклонение
        // видно и в следующем замере.
        peak = Math.max(peak, Math.min(Math.abs(previous), Math.abs(shift)));
      }

      if (isActual()) setReport({ key: target.key, shift, peak });
    },
    [registry],
  );

  return useMemo(
    () => ({ key, report, watch, cancel }),
    [key, report, watch, cancel],
  );
};
