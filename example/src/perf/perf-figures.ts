import type {
  AnchorListPerfStat,
  IAnchorListFrameStats,
  IAnchorListPerfReport,
} from "@epifanovmd/anchor-list";

import type { StatTone } from "../ui/Stat";
import type { IPerfNumbers } from "./usePerfSession";

/** Число замера, готовое к показу. */
export interface IPerfFigure {
  label: string;
  value: string;
  tone: StatTone;
}

/** До границы — хорошо, до второй — под вопросом, дальше — плохо. */
const grade = (value: number, good: number, poor: number): StatTone => {
  if (value <= good) return "success";

  return value <= poor ? "warning" : "danger";
};

const average = (report: IAnchorListPerfReport, name: AnchorListPerfStat) => {
  const { count, sum } = report.window.stats[name];

  return count === 0 ? undefined : sum / count;
};

const getFps = (
  frames: IAnchorListFrameStats,
  { durationMs }: IAnchorListPerfReport,
): number => Math.round((frames.frames * 1000) / Math.max(1, durationMs));

const formatPx = (value: number): string =>
  value < 0.05 ? "0" : value.toFixed(1);

const framesFigure = (
  label: string,
  frames: IAnchorListFrameStats | undefined,
  report: IAnchorListPerfReport,
): IPerfFigure => {
  if (!frames) return { label, tone: "neutral", value: "—" };

  const fps = getFps(frames, report);
  const expected = 1000 / frames.refreshMs;

  return {
    label,
    tone: grade(1 - fps / expected, 0.08, 0.25),
    value: String(fps),
  };
};

const blankFigure = ({ window }: IAnchorListPerfReport): IPerfFigure => {
  const { paintBlankFrames, paintFrames } = window.counters;
  const share =
    paintFrames === 0 ? 0 : Math.round((paintBlankFrames / paintFrames) * 100);

  return { label: "Пусто", tone: grade(share, 1, 10), value: `${share}%` };
};

/**
 * Худшее за сессию и сколько раз: рывок случается раз, и секундой позже его уже
 * не увидеть.
 */
const worstFigure = (
  label: string,
  { window }: IAnchorListPerfReport,
  name: AnchorListPerfStat,
  [good, poor]: [number, number],
): IPerfFigure => {
  const { count, max } = window.stats[name];
  const value = formatPx(max);

  return {
    label,
    tone: grade(max, good, poor),
    value: max > 1 && count > 1 ? `${value}×${count}` : value,
  };
};

const timeFigure = (
  label: string,
  report: IAnchorListPerfReport,
  name: AnchorListPerfStat,
  [good, poor]: [number, number],
): IPerfFigure => {
  const ms = average(report, name);

  if (ms === undefined) return { label, tone: "neutral", value: "—" };

  return { label, tone: grade(ms, good, poor), value: `${Math.round(ms)}` };
};

const countFigure = (label: string, value: number): IPerfFigure => ({
  label,
  tone: "neutral",
  value: String(value),
});

/** Главное — одной строкой: то, что видит глаз. */
export const getMainFigures = ({
  window,
  session,
}: IPerfNumbers): IPerfFigure[] => [
  framesFigure("UI, к/с", window.uiFrames, window),
  framesFigure("JS, к/с", window.frames, window),
  blankFigure(window),
  worstFigure("Рывок", session, "rowJerkPx", [1, 4]),
  worstFigure("Сдвиг", session, "rowDriftPx", [1, 4]),
  timeFigure("Данные, мс", session, "dataPaintMs", [50, 120]),
];

/** Остальное — рядами: кадры, цена прокрутки, переходы и открытие. */
export const getDetailFigures = ({
  window,
  session,
}: IPerfNumbers): IPerfFigure[][] => {
  const { counters } = window.window;
  const ui = window.uiFrames;

  return [
    [
      {
        label: "Пропуск UI",
        tone: grade(ui?.droppedFrames ?? 0, 2, 10),
        value: String(ui?.droppedFrames ?? "—"),
      },
      {
        label: "Пропуск JS",
        tone: grade(window.frames.droppedFrames, 5, 30),
        value: String(window.frames.droppedFrames),
      },
      {
        label: "Худший JS, мс",
        tone: grade(window.frames.worstMs, 34, 100),
        value: String(Math.round(window.frames.worstMs)),
      },
    ],
    [
      countFigure("Рендеров", counters.cellRender),
      countFigure("Замеров", counters.measure),
      countFigure("Новых ячеек", counters.containerNew),
    ],
    [
      timeFigure("Открытие, мс", session, "openMs", [150, 400]),
      timeFigure("Переход, мс", session, "jumpMs", [500, 900]),
      worstFigure("Мимо цели", session, "jumpErrorPx", [1, 4]),
      worstFigure("Скрыто", session, "jumpHiddenPx", [1, 20]),
    ],
  ];
};
