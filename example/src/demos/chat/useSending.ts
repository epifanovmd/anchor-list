import { useCallback, useEffect, useRef } from "react";

import type { IChatMessage } from "./chat-message";
import { OWN_AUTHOR } from "./chat-message";
import type { IChatFeedModel } from "./useChatFeed";
import type { ComposerTarget } from "./useComposer";

const SENT_AFTER_MS = 500;
const READ_AFTER_MS = 1200;

/**
 * Отправка набранного: новое сообщение, ответ или правка.
 *
 * @param onSent в ленту встало своё сообщение — его показывают всегда.
 */
export const useSending = (
  { append, update }: Pick<IChatFeedModel, "append" | "update">,
  onSent: () => void,
): ((text: string, target: ComposerTarget) => void) => {
  const timers = useRef(new Set<ReturnType<typeof setTimeout>>());

  useEffect(() => {
    const pending = timers.current;

    return () => pending.forEach(clearTimeout);
  }, []);

  const later = useCallback(
    (delayMs: number, seq: number, change: Partial<IChatMessage>) => {
      const timer = setTimeout(() => {
        timers.current.delete(timer);
        update(seq, change);
      }, delayMs);

      timers.current.add(timer);
    },
    [update],
  );

  return useCallback(
    (text, target) => {
      if (target.type === "edit") {
        update(target.message.seq, { isEdited: true, text });

        return;
      }

      const seq = append([
        {
          author: OWN_AUTHOR,
          delivery: "sending",
          mediaRatio: undefined,
          own: true,
          reactions: undefined,
          replyTo: target.type === "reply" ? target.message.seq : undefined,
          text,
        },
      ]);

      later(SENT_AFTER_MS, seq, { delivery: "sent" });
      later(READ_AFTER_MS, seq, { delivery: "read" });
      onSent();
    },
    [append, update, later, onSent],
  );
};
