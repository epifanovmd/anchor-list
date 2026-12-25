/**
 * Сколько идёт анимированный скролл на Android, мс.
 *
 * 250 — длительность самой анимации, остальное — запас на доставку команды.
 */
const ANDROID_SCROLL_ANIMATION_MS = 300;

/** Часы собственных анимаций скролла. */
export interface IScrollAnimationClock {
  /** Команда ушла; анимированная заводит часы заново. */
  onCommand: (animated: boolean | undefined) => void;
  isAnimating: () => boolean;
}

/**
 * Идёт ли анимация скролла, начатая командой списка.
 *
 * Зачем нужны: на Android мгновенный `scrollTo` не отменяет начатую анимацию —
 * она продолжает ехать и увозит ленту с места, куда та только что прыгнула.
 * Узнать о ней у нативного слоя нельзя, остаётся помнить самому. На iOS система
 * отменяет анимацию сама, и ждать там нечего.
 */
export const createScrollAnimationClock = (
  platform: string,
  now: () => number = Date.now,
): IScrollAnimationClock => {
  let until = 0;

  return {
    onCommand: animated => {
      if (animated && platform === "android") {
        until = now() + ANDROID_SCROLL_ANIMATION_MS;
      }
    },
    isAnimating: () => now() < until,
  };
};
