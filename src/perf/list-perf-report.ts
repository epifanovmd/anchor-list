import type { IFrameStats } from "./frame-histogram";
import type { IListPerfStatValue, IListPerfWindow } from "./list-perf-metrics";

/** Числа одного списка. */
export interface IListPerfSection {
  /** Проп `perfLabel`; без него — «список» с номером. */
  label: string;
  window: IListPerfWindow;
}

/** Всё, из чего собирается одна строка лога. */
export interface IListPerfReport {
  /** Имя сессии. */
  label: string;
  /** Заголовок строки: окно или итог сессии. */
  title: string;
  durationMs: number;
  /** Кадры JS-потока: в нём считается виртуализация. */
  frames: IFrameStats;
  /** Кадры UI-потока: прокрутка и анимации. Без Reanimated их взять неоткуда. */
  uiFrames?: IFrameStats;
  /** Все списки вместе и то, что посчитало приложение. */
  window: IListPerfWindow;
  /** Каждый список отдельно. */
  lists: IListPerfSection[];
}

const avg = (stat: IListPerfStatValue): number =>
  stat.count === 0 ? 0 : stat.sum / stat.count;

/** Среднее и максимум одной величины — «сред/макс». */
const pair = (stat: IListPerfStatValue, digits = 1): string =>
  `${avg(stat).toFixed(digits)}/${stat.max.toFixed(digits)}`;

const formatFrames = (
  title: string,
  frames: IFrameStats,
  seconds: number,
): string =>
  `  ${title.padEnd(9)} ${(frames.frames / seconds).toFixed(0)}fps из ${(
    1000 / frames.refreshMs
  ).toFixed(0)} · медиана ${frames.medianMs.toFixed(
    0,
  )}мс · p95 ${frames.p95Ms.toFixed(0)}мс · пропущено ${
    frames.droppedFrames
  } · длинных ${frames.longFrames} · худший ${frames.worstMs.toFixed(0)}мс`;

/** Главное про один список — когда их в окне несколько. */
const formatSection = ({ label, window }: IListPerfSection): string => {
  const { counters, stats } = window;

  return `  · ${label}: ${stats.scrollPx.sum.toFixed(0)}px · ячеек ${
    counters.cellRender
  } · пустых кадров ${counters.paintBlankFrames} из ${
    counters.paintFrames
  } · рывков ${counters.rowJerk} · сдвигов ${counters.rowDrift}`;
};

/**
 * Отчёт одного окна замера — одной строкой на раздел.
 *
 * Разделы, по которым за окно ничего не происходило, не печатаются: в логе
 * быстрого скролла важно видеть, что изменилось между итерациями, а не полную
 * таблицу нулей.
 */
export const formatListPerfReport = ({
  label,
  title,
  durationMs,
  frames,
  uiFrames,
  window,
  lists,
}: IListPerfReport): string => {
  const seconds = Math.max(durationMs, 1) / 1000;
  const { counters, stats } = window;
  const lines = [`[list·${label}] ${title} ${seconds.toFixed(1)}с`];

  // Медиана и p95 отвечают на разные вопросы: первая — как список идёт обычно,
  // вторая — где живёт рывок. Одного худшего кадра для этого мало: он бывает и
  // от чужой работы в приложении.
  lines.push(formatFrames("кадры JS", frames, seconds));
  if (uiFrames) lines.push(formatFrames("кадры UI", uiFrames, seconds));

  if (stats.openMs.count > 0) {
    lines.push(`  показ     ${pair(stats.openMs, 0)}мс от монтирования`);
  }

  if (counters.dataPaint > 0) {
    lines.push(
      `  данные    ${counters.dataPaint} смен · до экрана ${pair(
        stats.dataPaintMs,
        0,
      )}мс`,
    );
  }

  if (counters.rowJerk > 0 || counters.rowDrift > 0) {
    lines.push(
      `  строка    рывков ${counters.rowJerk} на ${pair(
        stats.rowJerkPx,
        1,
      )}px · сдвигов ${counters.rowDrift} на ${pair(stats.rowDriftPx, 1)}px`,
    );
  }

  if (stats.jumpMs.count > 0) {
    lines.push(
      `  переходы  ${stats.jumpMs.count} · ${pair(
        stats.jumpMs,
        0,
      )}мс · мимо ${counters.jumpMissed} на ${pair(
        stats.jumpErrorPx,
        1,
      )}px · скрыто ${pair(stats.jumpHiddenPx, 0)}px`,
    );
  }

  if (counters.scrollEvents > 0) {
    const parts = [
      `${counters.scrollEvents} соб`,
      `${stats.scrollPx.sum.toFixed(0)}px`,
    ];

    if (stats.velocity.count > 0) {
      parts.push(`v ${stats.velocity.max.toFixed(1)}px/мс`);
    }

    if (stats.lagPx.count > 0) parts.push(`лаг ${pair(stats.lagPx, 0)}px`);
    if (stats.scrollMs.count > 0) parts.push(`JS ${pair(stats.scrollMs, 2)}мс`);

    lines.push(`  скролл    ${parts.join(" · ")}`);
  }

  if (counters.rangeCalc > 0) {
    lines.push(
      `  диапазон  ${counters.rangeCalc} пересчётов · ${pair(
        stats.rangeMs,
        2,
      )}мс · слито ${counters.passDeferred}+${counters.passMerged} · добор ${counters.passFill} · без запаса ${
        counters.passOverrun
      } · скачков ${counters.passVisibleFirst} · окно ${avg(
        stats.windowItems,
      ).toFixed(0)} · контейнеров ${stats.containers.max}`,
    );
  }

  if (counters.bind > 0) {
    lines.push(
      `  привязка  ${counters.bind} (кэш ${counters.bindCached}, без правок ${counters.bindSkipped}) · перепривязок ${counters.rebind} · освобождено ${counters.release} · новых ${counters.containerNew}`,
    );
  }

  if (counters.rangeCalc > 0) {
    const parts: string[] = [];

    if (counters.paintBlankFrames > 0) {
      parts.push(
        `${counters.paintBlankFrames} из ${counters.paintFrames} кадров · ${pair(
          stats.paintBlankPx,
          0,
        )}px`,
      );
    }

    if (counters.blankFrames > 0) {
      parts.push(
        `проходов JS ${counters.blankFrames} · ${pair(
          stats.blankPx,
          0,
        )}px · не привязано ${counters.blankAfterBind} · ${pair(
          stats.blankAfterPx,
          0,
        )}px`,
      );
    }

    lines.push(`  пустоты   ${parts.length > 0 ? parts.join(" · ") : "нет"}`);
  }

  if (stats.stickyMs.count > 0) {
    lines.push(
      `  стики     ${counters.stickyPinned} закреплений · ${pair(
        stats.stickyMs,
        2,
      )}мс`,
    );
  }

  if (counters.measure > 0 || counters.measureSkipped > 0) {
    lines.push(
      `  измерения ${counters.measure} · принято ${
        counters.measureApplied
      } · пропущено ${counters.measureSkipped} · правка ${pair(
        stats.resizePx,
        0,
      )}px`,
    );
  }

  if (counters.flush > 0) {
    lines.push(
      `  раскладка ${counters.flush} flush · задержка ${pair(
        stats.flushDelayMs,
        1,
      )}мс · ${pair(stats.flushMs, 2)}мс`,
    );
  }

  if (counters.mvcpCapture > 0 || counters.mvcpRestore > 0) {
    lines.push(
      `  mvcp      ${counters.mvcpCapture} захватов · ${counters.mvcpRestore} восстановлений (данные ${counters.mvcpByData} / размер ${counters.mvcpBySize}) · на броске пропущено ${counters.mvcpSkippedFast} · второй проход ${counters.mvcpSecondPass} · сдвиг ${pair(
        stats.mvcpShiftPx,
        0,
      )}px`,
    );

    if (
      counters.mvcpClamped > 0 ||
      counters.mvcpNoAnchor > 0 ||
      counters.mvcpFallbackAnchor > 0 ||
      counters.mvcpMissed > 0
    ) {
      lines.push(
        `            упор ${counters.mvcpClamped} · потеряно ${pair(
          stats.mvcpLostPx,
          0,
        )}px · без якоря ${counters.mvcpNoAnchor} · запасной якорь ${
          counters.mvcpFallbackAnchor
        } · промах ${counters.mvcpMissed} на ${pair(stats.mvcpErrorPx, 0)}px`,
      );
    }
  }

  if (counters.renderItem > 0 || counters.cellRender > 0) {
    const perThousand =
      stats.scrollPx.sum > 0
        ? (counters.cellRender / stats.scrollPx.sum) * 1000
        : 0;

    const own =
      counters.renderItem > 0 ? ` · своих ${counters.renderItem}` : "";

    lines.push(
      `  рендеры   ячеек ${
        counters.cellRender
      } · на 1000px ${perThousand.toFixed(0)}${own}`,
    );
  }

  if (lists.length > 1) lines.push(...lists.map(formatSection));

  return lines.join("\n");
};
