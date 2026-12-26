/** Замер узла на UI-потоке. */
export interface INodeBox {
  /** Место внутри родителя. */
  x: number;
  y: number;
  width: number;
  height: number;
  /** Место в окне. */
  pageX: number;
  pageY: number;
}

/**
 * Где строка внутри контента.
 *
 * Worklet. Место в окне само по себе не годится: оно складывается из раскладки и
 * смещения ленты, а смещение в дереве React Native отстаёт от настоящего на кадр.
 * На каждой компенсации строка в нём на кадр улетала — рывком, которого на
 * экране не было. Смещение прибавляет вызывающий — то, что сообщил сам нативный
 * скролл.
 *
 * @param content любой узел, лежащий прямо в контенте.
 */
export const getPlaceInContent = (
  row: INodeBox,
  content: INodeBox,
  horizontal: boolean,
): number => {
  "worklet";

  return horizontal
    ? row.pageX - content.pageX + content.x
    : row.pageY - content.pageY + content.y;
};

/** Меньшая разница — округление раскладки, pt. */
const SAME_PLACE = 0.5;
/** Сдвиг ленты и строки совпали с точностью до шага нативного слоя, pt. */
const SAME_SHIFT = 1;
/** Дольше неподтверждённое место не ждёт: раскладку сменил не список, мс. */
const PENDING_MS = 500;

/** Место строки, которое уже на экране, и то, что до него ещё не дошло. */
export interface IPlaceGate {
  shown: number;
  /** Смещение ленты, при котором оно показано. */
  offset: number;
  /** Последний подтверждённый коммит. */
  commit: number;
  pending: number | undefined;
  pendingSince: number;
  /** Место меняется каждый кадр: строку ведёт анимация, ждать некого. */
  isAnimated: boolean;
}

/** Что видно на кадре. */
export interface IPlaceGateFrame {
  /** Смещение ленты. */
  offset: number;
  place: number;
  /** Номер последнего коммита, о котором сообщило ядро. */
  commit: number;
  now: number;
}

/**
 * Пропустить место строки, только когда оно дошло до экрана.
 *
 * Worklet. Раскладка видна из UI-потока с коммита, а монтируется в конце задачи,
 * которая его сделала. Вставка страницы — задача на несколько кадров, и всё это
 * время строка по раскладке уже на новом месте, а на экране — на прежнем. Ядро
 * сообщает о коммите тоже в конце задачи: до его слова новое место не в счёт.
 *
 * Анимацию ведёт сам UI-поток, и сообщать о ней некому. Её видно по тому, что
 * место меняется каждый кадр.
 */
export const passPlace = (
  gate: IPlaceGate | undefined,
  { place, commit, offset, now }: IPlaceGateFrame,
): IPlaceGate => {
  "worklet";

  const accept = (isAnimated: boolean): IPlaceGate => ({
    commit,
    isAnimated,
    offset,
    pending: undefined,
    pendingSince: now,
    shown: place,
  });

  if (
    gate === undefined ||
    commit !== gate.commit ||
    Math.abs(place - gate.shown) <= SAME_PLACE
  ) {
    return accept(false);
  }
  if (gate.isAnimated) return accept(true);

  // Лента сдвинулась на столько же: монтирование уже было, а слово ядра ещё в
  // пути. Так на Android.
  const shift = place - gate.shown;

  if (Math.abs(offset - gate.offset - shift) <= SAME_SHIFT)
    return accept(false);
  if (gate.pending === undefined) {
    return { ...gate, pending: place, pendingSince: now };
  }

  const isMoving = Math.abs(place - gate.pending) > SAME_PLACE;

  return isMoving || now - gate.pendingSince > PENDING_MS
    ? accept(isMoving)
    : gate;
};
