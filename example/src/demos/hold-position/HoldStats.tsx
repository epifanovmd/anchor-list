import type { FC } from "react";
import { memo } from "react";

import type { StatTone } from "../../ui";
import { Stat, StatRow } from "../../ui";
import type { IWitness } from "./useWitness";

interface IHoldStatsProps {
  witness: IWitness;
  total: number;
  isLoading: boolean;
}

/** Меньшее смещение — округление до пикселя, pt. */
const TOLERANCE = 1;

const toneOf = (value: number): StatTone =>
  Math.abs(value) <= TOLERANCE ? "success" : "warning";

const format = (value: number): string => {
  const rounded = Math.round(value * 10) / 10;

  return `${rounded > 0 ? "+" : ""}${rounded} pt`;
};

/** Итог последней операции: устояла ли строка. */
export const HoldStats: FC<IHoldStatsProps> = memo(
  ({ witness: { key, report }, total, isLoading }) => (
    <StatRow>
      <Stat
        label={key === undefined ? "Сдвиг строки" : `Сдвиг ${key}`}
        value={report ? format(report.shift) : "—"}
        tone={report ? toneOf(report.shift) : "neutral"}
      />
      <Stat
        label={"По дороге"}
        value={report ? format(report.peak) : "—"}
        tone={report ? toneOf(report.peak) : "neutral"}
      />
      <Stat label={"Строк"} value={isLoading ? `${total}…` : String(total)} />
    </StatRow>
  ),
);

HoldStats.displayName = "HoldStats";
