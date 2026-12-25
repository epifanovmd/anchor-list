import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import type {
  ILiveChatFeed,
  ILiveMessage,
  LiveChatRowData,
} from "./live-chat-data";
import {
  buildLiveFeed,
  createLiveMessage,
  createServerMessage,
  OWN_AUTHOR,
} from "./live-chat-data";

/** Сколько сообщений лежит на «сервере» до открытия чата. */
const HISTORY_LENGTH = 20000;
const WINDOW_SIZE = 80;
const PAGE_SIZE = 40;
/** Сколько из последних сообщений не прочитано к открытию. */
const UNREAD_ON_OPEN = 12;
/** Ответ сервера: страница обязана приходить посреди прокрутки. */
const LOAD_DELAY_MS = 350;
const SEND_DELAY_MS = 500;
const READ_DELAY_MS = 1200;

/** Загруженный кусок переписки: `[from, to)`. */
interface ILoadedRange {
  from: number;
  to: number;
}

export interface ILiveChatOptions {
  /** Задержка ответа сервера, мс. */
  loadDelayMs?: number;
}

export interface ILiveChat extends ILiveChatFeed {
  /** Загружен самый конец переписки: новые сообщения встают сразу в ленту. */
  isLatest: boolean;
  hasOlder: boolean;
  /** Сообщения, пришедшие, пока лента не у конца. */
  unreadCount: number;
  loadOlder: () => void;
  loadNewer: () => void;
  /** Загрузить кусок вокруг сообщения; лента целиком сменится. */
  openAround: (seq: number) => void;
  openLatest: () => void;
  isLoaded: (seq: number) => boolean;
  receive: (count?: number, overrides?: Partial<ILiveMessage>) => void;
  send: (text: string) => void;
  toggleReaction: (seq: number) => void;
  edit: (seq: number, text: string) => void;
  remove: (seq: number) => void;
  markRead: () => void;
}

const clampRange = (from: number, to: number, total: number): ILoadedRange => ({
  from: Math.max(0, from),
  to: Math.min(total, to),
});

/**
 * Чат с живыми сообщениями поверх «сервера» в памяти.
 *
 * Загружен всегда один сплошной кусок. Он растёт в обе стороны, а переход к
 * далёкому ответу заменяет его целиком — тогда у куска снова два открытых
 * конца, и новые сообщения в ленту не встают, пока до конца не доехали.
 */
export const useLiveChat = ({
  loadDelayMs = LOAD_DELAY_MS,
}: ILiveChatOptions = {}): ILiveChat => {
  const [total, setTotal] = useState(HISTORY_LENGTH);
  const [range, setRange] = useState<ILoadedRange>(() =>
    clampRange(HISTORY_LENGTH - WINDOW_SIZE, HISTORY_LENGTH, HISTORY_LENGTH),
  );
  /** Отличия от сервера: живые, правленные и удалённые сообщения. */
  const [patches, setPatches] = useState<
    ReadonlyMap<number, ILiveMessage | null>
  >(() => new Map());
  const [unreadCount, setUnreadCount] = useState(0);
  const history = useRef(new Map<number, ILiveMessage>());
  const rowCache = useRef(new Map<string, LiveChatRowData>());
  const loading = useRef({ older: false, newer: false });
  const timers = useRef(new Set<ReturnType<typeof setTimeout>>());

  const later = useCallback((run: () => void, delay: number) => {
    const timer = setTimeout(() => {
      timers.current.delete(timer);
      run();
    }, delay);

    timers.current.add(timer);
  }, []);

  useEffect(() => {
    const pending = timers.current;

    return () => pending.forEach(clearTimeout);
  }, []);

  const getMessage = useCallback(
    (seq: number): ILiveMessage | null => {
      const patch = patches.get(seq);

      if (patch !== undefined) return patch;

      let message = history.current.get(seq);

      if (!message) {
        message = createServerMessage(seq);
        history.current.set(seq, message);
      }

      return message;
    },
    [patches],
  );

  const feed = useMemo(() => {
    const messages: ILiveMessage[] = [];

    for (let seq = range.from; seq < range.to; seq++) {
      const message = getMessage(seq);

      if (message) messages.push(message);
    }

    return buildLiveFeed(
      messages,
      HISTORY_LENGTH - UNREAD_ON_OPEN,
      rowCache.current,
      range.from > 0 ? (getMessage(range.from - 1) ?? undefined) : undefined,
    );
  }, [range, getMessage]);

  /** Состояние для колбэков: сами они от него не пересоздаются. */
  const latest = useRef({ total, range, getMessage });

  useEffect(() => {
    latest.current = { total, range, getMessage };
  }, [total, range, getMessage]);

  const patch = useCallback(
    (seq: number, change: (message: ILiveMessage) => ILiveMessage | null) =>
      setPatches(current => {
        const known = current.get(seq);
        const message =
          known === undefined
            ? (history.current.get(seq) ?? createServerMessage(seq))
            : known;

        return message === null
          ? current
          : new Map(current).set(seq, change(message));
      }),
    [],
  );

  const append = useCallback((messages: ILiveMessage[]) => {
    const { total: before, range: loaded } = latest.current;
    const after = before + messages.length;

    // Сразу, а не из эффекта: два сообщения подряд обязаны встать на разные
    // места, даже если рендера между ними не было.
    latest.current = {
      ...latest.current,
      total: after,
      range: loaded.to === before ? { ...loaded, to: after } : loaded,
    };

    setPatches(current => {
      const next = new Map(current);

      for (const message of messages) next.set(message.seq, message);

      return next;
    });
    setTotal(after);
    setRange(current =>
      current.to === before ? { ...current, to: after } : current,
    );
  }, []);

  const receive = useCallback(
    (count = 1, overrides: Partial<ILiveMessage> = {}) => {
      const { total: from } = latest.current;
      const day = createServerMessage(HISTORY_LENGTH - 1).day;

      append(
        Array.from({ length: count }, (_, index) =>
          createLiveMessage(from + index, day, overrides),
        ),
      );
      setUnreadCount(current => current + count);
    },
    [append],
  );

  const send = useCallback(
    (text: string) => {
      const seq = latest.current.total;
      const day = createServerMessage(HISTORY_LENGTH - 1).day;

      append([
        createLiveMessage(seq, day, {
          author: OWN_AUTHOR,
          mediaRatio: undefined,
          own: true,
          reactions: undefined,
          status: "sending",
          text,
        }),
      ]);
      later(
        () => patch(seq, message => ({ ...message, status: "sent" })),
        SEND_DELAY_MS,
      );
      later(
        () => patch(seq, message => ({ ...message, status: "read" })),
        READ_DELAY_MS,
      );
    },
    [append, later, patch],
  );

  const loadOlder = useCallback(() => {
    if (loading.current.older || latest.current.range.from === 0) return;

    loading.current.older = true;
    later(() => {
      loading.current.older = false;
      setRange(current => ({
        ...current,
        from: Math.max(0, current.from - PAGE_SIZE),
      }));
    }, loadDelayMs);
  }, [later, loadDelayMs]);

  const loadNewer = useCallback(() => {
    const { range: loaded, total: all } = latest.current;

    if (loading.current.newer || loaded.to === all) return;

    loading.current.newer = true;
    later(() => {
      loading.current.newer = false;
      setRange(current => ({
        ...current,
        to: Math.min(latest.current.total, current.to + PAGE_SIZE),
      }));
    }, loadDelayMs);
  }, [later, loadDelayMs]);

  const openAround = useCallback((seq: number) => {
    const half = WINDOW_SIZE / 2;

    setRange(clampRange(seq - half, seq + half, latest.current.total));
  }, []);

  const openLatest = useCallback(() => {
    const { total: all } = latest.current;

    setRange(clampRange(all - WINDOW_SIZE, all, all));
  }, []);

  const isLoaded = useCallback((seq: number) => {
    const { range: loaded, getMessage: get } = latest.current;

    return seq >= loaded.from && seq < loaded.to && get(seq) !== null;
  }, []);

  const toggleReaction = useCallback(
    (seq: number) =>
      patch(seq, message => ({
        ...message,
        reactions: message.reactions ? undefined : ["👍"],
      })),
    [patch],
  );
  const edit = useCallback(
    (seq: number, text: string) =>
      patch(seq, message => ({ ...message, edited: true, text })),
    [patch],
  );
  const remove = useCallback((seq: number) => patch(seq, () => null), [patch]);
  const markRead = useCallback(() => setUnreadCount(0), []);

  return {
    ...feed,
    isLatest: range.to === total,
    hasOlder: range.from > 0,
    unreadCount,
    loadOlder,
    loadNewer,
    openAround,
    openLatest,
    isLoaded,
    receive,
    send,
    toggleReaction,
    edit,
    remove,
    markRead,
  };
};
