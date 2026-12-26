import type { IExpectedShift } from "../../model";

/** Сдвига в пути нет. */
export const NO_EXPECTED_SHIFT: IExpectedShift = { from: -1, delta: 0 };

/** Смещение, не изменившееся с точностью до округления, px. */
const SAME_OFFSET = 0.5;

/**
 * Смещение скролла, каким оно станет, когда сдвиг применится.
 *
 * Worklet. Зачем нужно: новые места строк попадают на UI-поток на миллисекунды
 * раньше, чем нативный слой сдвинет скролл. В этот промежуток последнее
 * сообщение оказывается за кромкой, аватар уходит в слой копий и тут же
 * возвращается, — и если на промежуток пришлась граница кадра, он моргает на
 * каждой порции растущего ответа.
 *
 * Сдвиг учитывается, лишь пока смещение не двинулось с места: сдвинулось —
 * значит, он уже в нём, или лентой распорядился палец.
 *
 * @param alignMotion ход короткого контента вслед за клавиатурой: слой едет
 * трансформом, и для прилипания это то же, что скролл в другую сторону. Само
 * прижатие приходит с раскладкой — см. `useStickyOrigin`.
 */
export const getExpectedScroll = (
  scroll: number,
  shift: IExpectedShift,
  alignMotion = 0,
): number => {
  "worklet";

  const expected =
    Math.abs(scroll - shift.from) < SAME_OFFSET ? scroll + shift.delta : scroll;

  return expected - alignMotion;
};
