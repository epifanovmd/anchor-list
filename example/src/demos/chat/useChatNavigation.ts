import type { IAnchorListRef } from "@epifanovmd/anchor-list";
import type { RefObject } from "react";
import { useCallback, useLayoutEffect, useRef } from "react";

import { messageKey } from "./chat-message";
import type { IChatSettings } from "./chat-settings";
import type { IChatFeedModel } from "./useChatFeed";

export interface IChatNavigation {
  /** К сообщению; незагруженное — вместе со своим куском переписки. */
  openMessage: (seq: number) => void;
  /** К концу; если загружен другой кусок — сменит его. */
  openEnd: () => void;
  /** Показать конец, когда в ленту встанет новое. */
  revealEnd: () => void;
}

type NavigationSettings = Pick<
  IChatSettings,
  "isJumpAnimated" | "isJumpHighlighted" | "jumpPosition"
>;

/** Переходы по переписке, из которой загружен только кусок. */
export const useChatNavigation = (
  listRef: RefObject<IAnchorListRef | null>,
  {
    rows,
    isLatest,
    isLoaded,
    openAround,
    openLatest,
  }: Pick<
    IChatFeedModel,
    "rows" | "isLatest" | "isLoaded" | "openAround" | "openLatest"
  >,
  { isJumpAnimated, isJumpHighlighted, jumpPosition }: NavigationSettings,
): IChatNavigation => {
  /** Куда перейти, когда загрузится другой кусок переписки. */
  const pending = useRef<number | "end" | undefined>(undefined);

  const scrollToMessage = useCallback(
    (seq: number, animated: boolean) =>
      listRef.current?.scrollToKey({
        animated,
        highlight: isJumpHighlighted,
        key: messageKey(seq),
        viewPosition: jumpPosition,
      }),
    [listRef, isJumpHighlighted, jumpPosition],
  );

  // До отрисовки, а не после: список обязан узнать о переходе вместе с новым
  // куском, иначе на кадр покажет его строки на прежнем смещении.
  useLayoutEffect(() => {
    const target = pending.current;

    if (target === undefined) return;

    pending.current = undefined;
    if (target === "end") listRef.current?.scrollToEnd();
    else scrollToMessage(target, false);
  }, [rows, listRef, scrollToMessage]);

  const openMessage = useCallback(
    (seq: number) => {
      if (isLoaded(seq)) {
        scrollToMessage(seq, isJumpAnimated);

        return;
      }

      pending.current = seq;
      openAround(seq);
    },
    [isLoaded, isJumpAnimated, openAround, scrollToMessage],
  );

  const revealEnd = useCallback(() => {
    pending.current = "end";
    if (!isLatest) openLatest();
  }, [isLatest, openLatest]);

  const openEnd = useCallback(() => {
    if (isLatest) listRef.current?.scrollToEnd({ animated: isJumpAnimated });
    else revealEnd();
  }, [isLatest, isJumpAnimated, listRef, revealEnd]);

  return { openMessage, openEnd, revealEnd };
};
