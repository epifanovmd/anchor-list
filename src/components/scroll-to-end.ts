/** Команда «к концу» и то, что о конце известно. */
export interface IEndTargetParams {
  platform: string;
  animated: boolean | undefined;
  /** Граница скролла, посчитанная списком. */
  maxScroll: number;
}

/**
 * Запас за границу скролла, pt.
 *
 * Список складывает высоту из дробных размеров, а нативный слой — из целых
 * пикселей: без запаса лента могла бы встать на пиксель раньше конца. Лишнее
 * обрезает сам `ScrollView`.
 */
const END_OVERSHOOT = 1;

/**
 * Куда вести анимацию к концу; `undefined` — обычным `scrollToEnd`.
 *
 * Зачем нужно: на Android он анимирует смещение к полной высоте контента, а не
 * к границе прокрутки, — на целый экран дальше, чем можно доехать. Лента
 * упирается в край на полном ходу, задолго до конца анимации: вместо плавного
 * приезда сообщения — рывок в три-четыре кадра. На iOS цель честная, и своя
 * команда там точнее: она берёт размер контента в момент выполнения.
 */
export const getEndTarget = ({
  platform,
  animated,
  maxScroll,
}: IEndTargetParams): number | undefined =>
  platform === "android" && animated && maxScroll > 0
    ? maxScroll + END_OVERSHOOT
    : undefined;
