/** Что известно о собственном сдвиге списка на этом кадре. */
export interface IOwnShiftParams {
  /** Смещение, которое запросили сами кадром раньше. */
  requested: number;
  /** Настоящее смещение. */
  scroll: number;
  /** Сдвиг, о котором нативный слой уже попросили. */
  shift: number;
}

/**
 * Дошёл ли собственный сдвиг списка до смещения.
 *
 * Worklet. Зачем нужно: смещение ведут двое. Тот, кто ставит его каждый кадр —
 * ход к цели или нижний отступ, — считает от прошлого своего значения, и сдвиг,
 * которым список удержал позицию, он бы стёр: выросшее у конца сообщение
 * оставалось под клавиатурой. А прибавленный раньше времени сдвиг нативный слой
 * прибавил бы ещё раз. Поэтому он учитывается, когда виден в самом смещении.
 */
export const isShiftApplied = ({
  requested,
  scroll,
  shift,
}: IOwnShiftParams): boolean => {
  "worklet";

  return Math.abs(scroll - requested - shift) < Math.abs(scroll - requested);
};

/** Учёт собственного сдвига между кадрами. */
export interface IOwnShiftState {
  /** Сдвиг, который ещё не виден в смещении. */
  pending: number;
  /** Суммарный сдвиг списка, о котором уже знаем. */
  seen: number;
  /** Когда и на каком смещении сдвиг заметили. */
  since: number;
  noticedAt: number;
  /** Последнее расхождение с запрошенным, которому не нашлось причины. */
  stray: number;
  strayAt: number;
}

export const OWN_SHIFT_IDLE: IOwnShiftState = {
  noticedAt: 0,
  pending: 0,
  seen: 0,
  since: 0,
  stray: 0,
  strayAt: 0,
};

/** Что видно на этом кадре. */
export interface IOwnShiftFrame {
  /** Суммарный сдвиг, о котором список попросил нативный слой. */
  adjust: number;
  scroll: number;
  /** Смещение, которое запросили сами кадром раньше. */
  requested: number | undefined;
  now: number;
}

/**
 * Дольше сдвиг не ждём, мс.
 *
 * Нативный слой применяет его за кадр-другой. Не проявился — значит, был
 * учтён ещё до того, как его заметили; прибавь его теперь, и ход к сообщению
 * промахнулся бы ровно на него.
 */
const SHIFT_TIMEOUT_MS = 60;

/** Точность, с которой расхождение узнаётся как сдвиг: смещение округляется. */
const SAME_SHIFT_PX = 1;

/**
 * Забрать дошедший сдвиг; `shift` — ноль, если забирать нечего.
 *
 * Worklet. О сдвиге узнают двумя путями: из смещения, когда его применил
 * нативный слой, и из сигнала списка — он идёт через JS и на медленном телефоне
 * приходит позже. Тогда лента к этому времени уже возвращена на прежнее
 * место, и ждать нечего: сдвиг был, его стёрли. Поэтому расхождение без причины
 * помнится, и сдвиг той же величины считается дошедшим сразу.
 */
export const takeOwnShift = (
  state: IOwnShiftState,
  { adjust, scroll, requested, now }: IOwnShiftFrame,
): { state: IOwnShiftState; shift: number } => {
  "worklet";

  const next = { ...state };

  if (requested !== undefined && Math.abs(scroll - requested) > SAME_SHIFT_PX) {
    next.stray = scroll - requested;
    next.strayAt = now;
  }

  if (adjust !== state.seen) {
    next.pending += adjust - state.seen;
    next.seen = adjust;
    next.since = now;
    next.noticedAt = scroll;
  }

  const shift = next.pending;

  if (shift === 0) return { state: next, shift: 0 };

  const wasErased =
    next.stray !== 0 &&
    now - next.strayAt <= SHIFT_TIMEOUT_MS &&
    Math.abs(next.stray - shift) < SAME_SHIFT_PX;

  if (
    wasErased ||
    (now - next.since <= SHIFT_TIMEOUT_MS &&
      isShiftApplied({
        requested: requested ?? next.noticedAt,
        scroll,
        shift,
      }))
  ) {
    return { state: { ...next, pending: 0, stray: 0 }, shift };
  }

  if (now - next.since > SHIFT_TIMEOUT_MS) next.pending = 0;

  return { state: next, shift: 0 };
};

/** Дошедший сдвиг и то, что цель о нём уже знала. */
export interface ITargetShiftParams {
  /** Сдвиг, дошедший на этом кадре; ноль — не дошёл. */
  applied: number;
  /** Сколько ещё ждём. */
  pending: number;
  /** Сдвиг, бывший в пути, когда цель считали: в ней он уже учтён. */
  known: number;
}

/**
 * На сколько подвинуть цель хода и что помнить дальше.
 *
 * Worklet. Учтённое помнится, только пока его ждём. Сдвиг, забытый по времени,
 * обязан забыться и здесь: останься он — следующий, пусть и крошечный, вернул бы
 * его с обратным знаком, и строка вставала бы мимо цели на его величину.
 */
export const resolveTargetShift = ({
  applied,
  pending,
  known,
}: ITargetShiftParams): { shift: number; known: number } => {
  "worklet";

  return {
    shift: applied === 0 ? 0 : applied - known,
    known: pending === 0 ? 0 : known,
  };
};
