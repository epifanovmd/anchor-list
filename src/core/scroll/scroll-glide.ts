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

/** Ход, который догоняет растущий конец. */
export interface IFollowState {
  offset: number;
  /** Скорость, px/с: её сохранение и делает ход ровным. */
  velocity: number;
}

export interface IFollowFrame extends IFollowState {
  /** Конец прокрутки прямо сейчас. */
  end: number;
  /** Прошло с прошлого кадра, мс. */
  elapsed: number;
}

/** Упругость следования, 1/с: выше — лента ближе к концу, ниже — ровнее. */
const FOLLOW_STIFFNESS = 10;
/** Ближе и медленнее этого лента уже стоит у конца: px и px/с. */
const FOLLOW_REST_DISTANCE = 0.5;
const FOLLOW_REST_VELOCITY = 10;

/**
 * Следующий кадр следования за концом.
 *
 * Worklet. Критически затухающая пружина, а не анимация до цели: конец растущего
 * ответа отодвигается по нескольку раз за анимацию, и перезапуск на каждой строке
 * гнал бы ленту толчками — от полной скорости до нуля и снова. Здесь скорость
 * переходит из кадра в кадр. Решение точное, поэтому путь не зависит от частоты
 * кадров.
 */
export const stepFollow = ({
  offset,
  velocity,
  end,
  elapsed,
}: IFollowFrame): IFollowState => {
  "worklet";

  const seconds = elapsed / 1000;
  const distance = offset - end;
  const pull = (velocity + FOLLOW_STIFFNESS * distance) * seconds;
  const decay = Math.exp(-FOLLOW_STIFFNESS * seconds);
  const nextDistance = (distance + pull) * decay;
  const nextVelocity = (velocity - FOLLOW_STIFFNESS * pull) * decay;

  if (
    Math.abs(nextDistance) < FOLLOW_REST_DISTANCE &&
    Math.abs(nextVelocity) < FOLLOW_REST_VELOCITY
  ) {
    return { offset: end, velocity: 0 };
  }

  return { offset: end + nextDistance, velocity: nextVelocity };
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
