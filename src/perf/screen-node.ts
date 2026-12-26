/** Узел строки: место на экране знает только он. */
export interface IScreenNode {
  measureInWindow: (
    callback: (x: number, y: number, width: number, height: number) => void,
  ) => void;
}
