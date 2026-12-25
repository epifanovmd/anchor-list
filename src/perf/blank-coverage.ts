/**
 * Что из контента действительно нарисовано.
 *
 * Координаты контента — те же, что у нативного смещения: сверять их предстоит
 * на UI-потоке, где о шапке и начале координат строк ничего не известно.
 */
export interface IListCoverage {
  /** Закрытые отрезки подряд: начало, конец, начало, конец… по возрастанию. */
  segments: number[];
  /** Границы строк: выше лежит шапка, ниже подвал — их список не рисует. */
  start: number;
  end: number;
}

/** Пустоты, накопленные UI-потоком с прошлого окна. */
export interface IBlankFrames {
  frames: number;
  blankFrames: number;
  sumPx: number;
  maxPx: number;
}

/** Пустое окно: ни одного проверенного кадра. */
export const createBlankFrames = (): IBlankFrames => ({
  frames: 0,
  blankFrames: 0,
  sumPx: 0,
  maxPx: 0,
});

/**
 * Стык строк меньше этого — округление раскладки, px.
 *
 * Строка рисуется своей высотой, а позиция соседа — сумма округлённых: на
 * каждом стыке набегает до пикселя, и десяток строк в кадре выглядел бы
 * дырой в десяток точек.
 */
const SEAM_PX = 1.5;

/** Склеить отрезки строк в сплошные участки; вход — по возрастанию начала. */
export const mergeSegments = (
  rows: readonly { start: number; end: number }[],
): number[] => {
  const segments: number[] = [];

  for (const { start, end } of rows) {
    const last = segments.length - 1;

    if (last > 0 && start - segments[last]! <= SEAM_PX) {
      segments[last] = Math.max(segments[last]!, end);
    } else {
      segments.push(start, end);
    }
  }

  return segments;
};

/** Незакрытая часть вьюпорта, px. */
export const getBlankPx = (
  { segments, start, end }: IListCoverage,
  offset: number,
  scrollLength: number,
): number => {
  "worklet";

  const top = Math.max(offset, start);
  const bottom = Math.min(offset + scrollLength, end);

  if (bottom <= top) return 0;

  let covered = 0;

  for (let i = 0; i < segments.length; i += 2) {
    const from = Math.max(segments[i]!, top);
    const to = Math.min(segments[i + 1]!, bottom);

    if (to > from) covered += to - from;
  }

  return Math.max(0, bottom - top - covered);
};
