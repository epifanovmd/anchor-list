import { useCallback, useEffect, useState } from "react";

import type { IChatFeedModel } from "./useChatFeed";

export interface IIncoming {
  isLive: boolean;
  toggleLive: () => void;
  receive: (count: number) => void;
  /** Сообщения, пришедшие, пока лента не у конца. */
  unreadCount: number;
}

interface IIncomingOptions {
  append: IChatFeedModel["append"];
  intervalMs: number;
  /** Конец ленты на экране: пришедшее прочитано сразу. */
  isAtLatest: boolean;
}

/** Чужие сообщения: по кнопке и сами по себе. */
export const useIncoming = ({
  append,
  intervalMs,
  isAtLatest,
}: IIncomingOptions): IIncoming => {
  const [isLive, setLive] = useState(false);
  const [unreadCount, setUnreadCount] = useState(0);

  const receive = useCallback(
    (count: number) => {
      append(Array.from({ length: count }, () => ({})));
      setUnreadCount(current => current + count);
    },
    [append],
  );

  useEffect(() => {
    if (!isLive) return;

    const timer = setInterval(() => receive(1), intervalMs);

    return () => clearInterval(timer);
  }, [isLive, intervalMs, receive]);

  useEffect(() => {
    if (isAtLatest && unreadCount > 0) setUnreadCount(0);
  }, [isAtLatest, unreadCount]);

  const toggleLive = useCallback(() => setLive(value => !value), []);

  return { isLive, toggleLive, receive, unreadCount };
};
