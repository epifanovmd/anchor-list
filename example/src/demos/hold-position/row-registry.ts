import type { View } from "react-native";

/** Какой край строки обязан стоять: верх, а у конца ленты — низ. */
export type RowEdge = "top" | "bottom";

/**
 * Узлы смонтированных строк по ключу.
 *
 * Нужны, чтобы спросить место строки у нативного слоя, а не у списка: свой
 * расчёт список считает верным всегда, и проверять его им же — ни о чём.
 */
export class RowRegistry {
  private readonly nodes = new Map<string, View>();

  /** @returns функция, забывающая узел. */
  add(key: string, node: View): () => void {
    this.nodes.set(key, node);

    return () => {
      // Ключ мог уже переехать в другой контейнер.
      if (this.nodes.get(key) === node) this.nodes.delete(key);
    };
  }

  /** Край строки в окне; `undefined` — строка не смонтирована. */
  measure(key: string, edge: RowEdge): Promise<number | undefined> {
    const node = this.nodes.get(key);

    if (!node) return Promise.resolve(undefined);

    return new Promise(resolve =>
      node.measureInWindow((_x, y, _width, height) =>
        resolve(edge === "top" ? y : y + height),
      ),
    );
  }
}
