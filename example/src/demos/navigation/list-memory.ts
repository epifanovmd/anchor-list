import type {
  IAnchorListRef,
  IAnchorListScrollAnchor,
} from "@epifanovmd/anchor-list";
import { createAnchorListSizeCache } from "@epifanovmd/anchor-list";

/**
 * Что переживает закрытие экрана: место в списке и размеры строк.
 *
 * Место спрашивается у самого списка, пока он открыт: новый создаётся раньше,
 * чем закроется прежний, и записанное при закрытии он бы уже не застал.
 */
class ListMemory {
  readonly sizes = createAnchorListSizeCache();

  private list: IAnchorListRef | undefined;
  private lastAnchor: IAnchorListScrollAnchor | undefined;

  /** Где список стоит или стоял, когда его закрыли. */
  get anchor(): IAnchorListScrollAnchor | undefined {
    return this.list?.getScrollAnchor() ?? this.lastAnchor;
  }

  /** @returns функция закрытия: место остаётся в памяти. */
  attach(list: IAnchorListRef): () => void {
    this.list = list;

    return () => {
      this.lastAnchor = list.getScrollAnchor() ?? this.lastAnchor;
      if (this.list === list) this.list = undefined;
    };
  }
}

/** Одна на приложение: стенд размонтируется, а память — нет. */
export const listMemory = new ListMemory();
