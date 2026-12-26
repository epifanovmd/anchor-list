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
 * Где строка на экране, от начала вьюпорта.
 *
 * Worklet. Место в окне само по себе не годится: оно складывается из раскладки и
 * смещения ленты, а смещение в дереве React Native отстаёт от настоящего на кадр.
 * На каждой компенсации строка в нём на кадр улетала — рывком, которого на
 * экране не было. Поэтому из раскладки берётся только место внутри контента, а
 * смещение — то, что сообщил сам нативный скролл.
 */
export const getRowPlace = (
  row: INodeBox,
  /** Любой узел, лежащий прямо в контенте. */
  content: INodeBox,
  { offset, horizontal }: { offset: number; horizontal: boolean },
): { start: number; end: number } => {
  "worklet";

  const inContent = horizontal
    ? row.pageX - content.pageX + content.x
    : row.pageY - content.pageY + content.y;
  const start = inContent - offset;

  return { start, end: start + (horizontal ? row.width : row.height) };
};
