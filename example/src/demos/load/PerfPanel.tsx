import type { IAnchorListPerfReport } from "@epifanovmd/anchor-list";
import type { FC } from "react";
import { memo } from "react";

import type { StatTone } from "../../ui";
import { Stat, StatRow } from "../../ui";

interface IPerfPanelProps {
  report: IAnchorListPerfReport | undefined;
}

/** До границы — хорошо, до второй — под вопросом, дальше — плохо. */
const grade = (value: number, good: number, poor: number): StatTone => {
  if (value <= good) return "success";

  return value <= poor ? "warning" : "danger";
};

/** Главные числа замера; полный отчёт — в консоли. */
export const PerfPanel: FC<IPerfPanelProps> = memo(({ report }) => {
  if (!report) {
    return (
      <StatRow>
        <Stat label={"Замер"} value={"прокрутите список"} />
      </StatRow>
    );
  }

  const { frames, window, durationMs } = report;
  const { counters } = window;
  const fps = Math.round((frames.frames * 1000) / Math.max(1, durationMs));
  const blankPercent =
    counters.paintFrames === 0
      ? 0
      : Math.round((counters.paintBlankFrames / counters.paintFrames) * 100);

  return (
    <>
      <StatRow>
        <Stat label={"JS, кадр/с"} value={String(fps)} />
        <Stat
          label={"Длинных кадров"}
          value={String(frames.longFrames)}
          tone={grade(frames.longFrames, 1, 5)}
        />
        <Stat
          label={"Худший, мс"}
          value={String(Math.round(frames.worstMs))}
          tone={grade(frames.worstMs, 34, 100)}
        />
      </StatRow>
      <StatRow>
        <Stat
          label={"Кадров с пустотой"}
          value={`${blankPercent} %`}
          tone={grade(blankPercent, 1, 10)}
        />
        <Stat label={"Рендеров"} value={String(counters.renderItem)} />
        <Stat label={"Замеров"} value={String(counters.measure)} />
      </StatRow>
    </>
  );
});

PerfPanel.displayName = "PerfPanel";
