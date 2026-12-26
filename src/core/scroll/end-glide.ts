/** Размеры, из которых складывается конец прокрутки. */
export interface IEndGeometry {
  /** Высота контента без нижнего отступа. */
  baseHeight: number;
  insetEnd: number;
  scrollLength: number;
}

/** Смещение, при котором низ контента стоит на кромке отступа. */
export const getEndOffset = ({
  baseHeight,
  insetEnd,
  scrollLength,
}: IEndGeometry): number => {
  "worklet";

  return Math.max(0, baseHeight + insetEnd - scrollLength);
};

/** Положение хода к концу на одном кадре. */
export interface IGlideFrame {
  /** Откуда поехали. */
  from: number;
  /** Конец прокрутки прямо сейчас. */
  end: number;
  /** Пройденная доля пути, от нуля до единицы. */
  progress: number;
}

/**
 * Где лента на этом кадре хода к концу.
 *
 * Worklet. От места старта к нынешнему концу, а не «конец минус остаток»: во
 * втором случае конец, поехавший вниз вместе с панелью ввода, потянул бы ленту за
 * собой, и новое сообщение сначала проваливалось бы, а потом всплывало.
 */
export const getGlideOffset = ({
  from,
  end,
  progress,
}: IGlideFrame): number => {
  "worklet";

  return from + (end - from) * progress;
};

/**
 * Ход с места: разгон и торможение.
 *
 * Время зажато с обеих сторон: первому кадру Android отдаёт момент раньше
 * старта, и без зажима лента дёргалась бы назад.
 */
export const easeGlide = (time: number): number => {
  "worklet";

  const t = Math.min(1, Math.max(0, time));

  return t < 0.5 ? 2 * t * t : 1 - (2 - 2 * t) ** 2 / 2;
};

/** Ход с новой целью посреди прежнего: разгоняться заново незачем. */
export const easeRetarget = (time: number): number => {
  "worklet";

  const left = 1 - Math.min(1, Math.max(0, time));

  return 1 - left * left;
};
