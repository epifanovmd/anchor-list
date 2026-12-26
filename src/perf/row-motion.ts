/** Меньшее смещение — округление до пикселя, pt. */
const MOTION_TOLERANCE = 1;
/** Между кадрами строка сдвинулась меньше — считается, что стоит, pt. */
const STILL_TOLERANCE = 0.5;
/** Строка простояла столько — движение кончилось, мс. */
const SETTLE_MS = 120;

/** Движение наблюдаемой строки от покоя до покоя. */
export interface IRowMotion {
  /** Где строка стояла до движения. */
  rest: number;
  /** Где она на последнем кадре и с какого момента там стоит. */
  last: number;
  since: number;
  isMoving: boolean;
  /** Строка обязана была стоять всё это время. */
  isHeld: boolean;
  /** Самое дальнее, куда она уходила, и самый большой возврат оттуда. */
  max: number;
  min: number;
  fall: number;
  rise: number;
}

/** Что движение оставило после себя, pt. */
export interface IRowMotionResult {
  /** На сколько уехала строка, обязанная стоять. */
  drift: number;
  /** На сколько строка возвращалась назад по дороге. */
  jerk: number;
}

/** Строка стоит здесь; прежнее движение забыто. */
export const createRowMotion = (place: number, now: number): IRowMotion => {
  "worklet";

  return {
    rest: place,
    last: place,
    since: now,
    isMoving: false,
    isHeld: true,
    max: place,
    min: place,
    fall: 0,
    rise: 0,
  };
};

/**
 * Возврат против хода движения.
 *
 * Worklet. Лента у конца едет по замыслу: новое сообщение поднимает прежние, и
 * само смещение ни о чём не говорит. Но едет она в одну сторону. Строка,
 * которая ушла и вернулась, — рывок, где бы лента ни стояла.
 */
const getJerk = ({ rest, last, fall, rise }: IRowMotion): number => {
  "worklet";

  const moved = last - rest;
  const back =
    Math.abs(moved) <= MOTION_TOLERANCE
      ? Math.max(fall, rise)
      : moved > 0
        ? fall
        : rise;

  return back > MOTION_TOLERANCE ? back : 0;
};

/** Итог движения на этот момент; `undefined` — строка стояла. */
export const getRowMotionResult = (
  motion: IRowMotion,
): IRowMotionResult | undefined => {
  "worklet";

  if (!motion.isMoving) return undefined;

  const drift = Math.abs(motion.last - motion.rest);

  return {
    drift: motion.isHeld && drift > MOTION_TOLERANCE ? drift : 0,
    jerk: getJerk(motion),
  };
};

/** Где строка на этом кадре. */
export interface IRowMotionFrame {
  place: number;
  now: number;
  /** Строка обязана стоять: ленту никто не ведёт. */
  isHeld: boolean;
}

/**
 * Продолжить движение ещё одним кадром.
 *
 * Worklet. Место строки приходит от нативной раскладки, а не из расчёта списка:
 * свой расчёт список считает верным всегда, и проверять его им же — ни о чём.
 *
 * @returns движение дальше и итог, если строка только что встала.
 */
export const trackRowMotion = (
  motion: IRowMotion,
  { place, now, isHeld }: IRowMotionFrame,
): { motion: IRowMotion; result: IRowMotionResult | undefined } => {
  "worklet";

  const isMoving =
    motion.isMoving || Math.abs(place - motion.rest) > MOTION_TOLERANCE;

  if (!isMoving)
    return { motion: { ...motion, last: place }, result: undefined };

  const max = Math.max(motion.max, place);
  const min = Math.min(motion.min, place);
  const next: IRowMotion = {
    rest: motion.rest,
    last: place,
    since: Math.abs(place - motion.last) > STILL_TOLERANCE ? now : motion.since,
    isMoving: true,
    isHeld: isHeld && (motion.isHeld || !motion.isMoving),
    max,
    min,
    fall: Math.max(motion.fall, max - place),
    rise: Math.max(motion.rise, place - min),
  };

  if (now - next.since < SETTLE_MS) return { motion: next, result: undefined };

  return {
    motion: createRowMotion(place, now),
    result: getRowMotionResult(next),
  };
};

/** Наблюдение за строкой между кадрами. */
export interface IRowWatch {
  motion: IRowMotion;
  /** За кем следили и при каком поводе. */
  key: string;
  epoch: number;
  inset: number;
  /** Куда в последний раз ехал нижний отступ. */
  insetDirection: number;
}

/** Всё, что видно на кадре. */
export interface IRowWatchFrame {
  key: string;
  /** Номер повода: новые данные у конца ленты, просьба перейти. */
  epoch: number;
  place: number;
  now: number;
  /** Место под клавиатурой и полем ввода: лента едет за ним по замыслу. */
  inset: number;
  isHeld: boolean;
}

/** Отступ сменился меньше — дрожание производного значения, px. */
const INSET_TOLERANCE = 0.1;

/**
 * Следить за строкой ещё один кадр.
 *
 * Worklet. Разворот — рывок, только если повод у движения один. Новое сообщение
 * после удалённого, закрывшаяся клавиатура, просьба перейти обратно
 * разворачивают ленту законно: прежнее движение на них кончается, и считается
 * то, что оно успело.
 */
export const watchRow = (
  watch: IRowWatch | undefined,
  { key, epoch, place, now, inset, isHeld }: IRowWatchFrame,
): { watch: IRowWatch; result: IRowMotionResult | undefined } => {
  "worklet";

  if (watch === undefined || watch.key !== key) {
    return {
      watch: {
        epoch,
        inset,
        insetDirection: 0,
        key,
        motion: createRowMotion(place, now),
      },
      result: undefined,
    };
  }

  const insetMove = inset - watch.inset;
  const isInsetMoving = Math.abs(insetMove) >= INSET_TOLERANCE;
  const insetDirection = isInsetMoving
    ? Math.sign(insetMove)
    : watch.insetDirection;
  const isReset =
    epoch !== watch.epoch ||
    (isInsetMoving && insetDirection === -watch.insetDirection);
  const before = isReset ? getRowMotionResult(watch.motion) : undefined;
  // От места прошлого кадра, а не нынешнего: повод мог сдвинуть строку уже в нём.
  const next = trackRowMotion(
    isReset ? createRowMotion(watch.motion.last, now) : watch.motion,
    { isHeld: isHeld && !isInsetMoving, now, place },
  );

  return {
    watch: {
      epoch,
      inset: isInsetMoving ? inset : watch.inset,
      insetDirection,
      key,
      motion: next.motion,
    },
    result: next.result ?? (before && { drift: 0, jerk: before.jerk }),
  };
};
