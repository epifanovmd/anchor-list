import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import type { IRange } from "../../data";
import { useDelayedLoad } from "../../data";
import type { ChatFeedRowData, IChatFeed } from "./chat-feed";
import { buildChatFeed } from "./chat-feed";
import type { IChatMessage } from "./chat-message";
import {
  createHistoryMessage,
  createLiveMessage,
  getLastDay,
} from "./chat-message";

const WINDOW_SIZE = 80;
const PAGE_SIZE = 40;
/** Сколько из последних сообщений не прочитано к открытию. */
const UNREAD_ON_OPEN = 12;

export interface IChatFeedOptions {
  /** Сколько сообщений лежит на «сервере» до открытия чата. */
  historyLength: number;
  /** Задержка ответа сервера, мс. */
  loadDelayMs: number;
}

export interface IChatFeedModel extends IChatFeed {
  /** Загружен самый конец переписки: новые сообщения встают сразу в ленту. */
  isLatest: boolean;
  isLoading: boolean;
  loadOlder: () => void;
  loadNewer: () => void;
  /** Загрузить кусок вокруг сообщения; лента целиком сменится. */
  openAround: (seq: number) => void;
  openLatest: () => void;
  isLoaded: (seq: number) => boolean;
  /** Добавить сообщения в конец; отдаёт номер первого. */
  append: (messages: readonly Partial<IChatMessage>[]) => number;
  update: (seq: number, change: Partial<IChatMessage>) => void;
  remove: (seq: number) => void;
  /** Удалённых сообщений, которые можно вернуть. */
  removedCount: number;
  /** Вернуть последнее удалённое: оно встанет между прежними соседями. */
  restore: () => void;
}

const clampRange = (from: number, to: number, total: number): IRange => ({
  from: Math.max(0, from),
  to: Math.min(total, to),
});

/**
 * Переписка поверх «сервера» в памяти.
 *
 * Загружен всегда один сплошной кусок. Он растёт в обе стороны, а переход к
 * далёкому ответу заменяет его целиком — тогда у куска снова два открытых
 * конца, и новые сообщения в ленту не встают, пока до конца не доехали.
 */
export const useChatFeed = ({
  historyLength,
  loadDelayMs,
}: IChatFeedOptions): IChatFeedModel => {
  const [total, setTotal] = useState(historyLength);
  const [range, setRange] = useState<IRange>(() =>
    clampRange(historyLength - WINDOW_SIZE, historyLength, historyLength),
  );
  /** Отличия от истории: живые и правленые сообщения. */
  const [patches, setPatches] = useState<ReadonlyMap<number, IChatMessage>>(
    () => new Map(),
  );
  const [removed, setRemoved] = useState<readonly number[]>([]);
  const history = useRef(new Map<number, IChatMessage>());
  const rowCache = useRef(new Map<string, ChatFeedRowData>());
  /** Конец переписки сразу, без ожидания рендера: два сообщения подряд обязаны
   * встать на разные места. */
  const latestTotal = useRef(historyLength);

  const getMessage = useCallback(
    (seq: number): IChatMessage => {
      const patch = patches.get(seq);

      if (patch) return patch;

      let message = history.current.get(seq);

      if (!message) {
        message = createHistoryMessage(seq);
        history.current.set(seq, message);
      }

      return message;
    },
    [patches],
  );

  const feed = useMemo(() => {
    const hidden = new Set(removed);
    const messages: IChatMessage[] = [];

    for (let seq = range.from; seq < range.to; seq++) {
      if (!hidden.has(seq)) messages.push(getMessage(seq));
    }

    return buildChatFeed(
      messages,
      historyLength > WINDOW_SIZE ? historyLength - UNREAD_ON_OPEN : undefined,
      rowCache.current,
      range.from > 0 ? getMessage(range.from - 1) : undefined,
    );
  }, [range, removed, getMessage, historyLength]);

  const append = useCallback<IChatFeedModel["append"]>(
    messages => {
      const first = latestTotal.current;
      const next = first + messages.length;
      const day = getLastDay(historyLength);

      latestTotal.current = next;
      setPatches(current => {
        const merged = new Map(current);

        messages.forEach((message, index) =>
          merged.set(
            first + index,
            createLiveMessage(first + index, day, message),
          ),
        );

        return merged;
      });
      setTotal(next);
      setRange(current =>
        current.to === first ? { ...current, to: next } : current,
      );

      return first;
    },
    [historyLength],
  );

  const update = useCallback<IChatFeedModel["update"]>(
    (seq, change) =>
      setPatches(current =>
        new Map(current).set(seq, {
          ...(current.get(seq) ?? createHistoryMessage(seq)),
          ...change,
        }),
      ),
    [],
  );
  const remove = useCallback(
    (seq: number) => setRemoved(current => [...current, seq]),
    [],
  );
  const restore = useCallback(
    () => setRemoved(current => current.slice(0, -1)),
    [],
  );

  const older = useDelayedLoad(
    () =>
      setRange(current => ({
        ...current,
        from: Math.max(0, current.from - PAGE_SIZE),
      })),
    loadDelayMs,
  );
  const newer = useDelayedLoad(
    () =>
      setRange(current => ({
        ...current,
        to: Math.min(latestTotal.current, current.to + PAGE_SIZE),
      })),
    loadDelayMs,
  );
  const isLatest = range.to === total;
  const hasOlder = range.from > 0;
  const loadOlder = useCallback(() => {
    if (hasOlder) older.load();
  }, [hasOlder, older]);
  const loadNewer = useCallback(() => {
    if (!isLatest) newer.load();
  }, [isLatest, newer]);

  const openAround = useCallback((seq: number) => {
    const half = WINDOW_SIZE / 2;

    setRange(clampRange(seq - half, seq + half, latestTotal.current));
  }, []);
  const openLatest = useCallback(() => {
    const end = latestTotal.current;

    setRange(clampRange(end - WINDOW_SIZE, end, end));
  }, []);

  /** Состояние для колбэка: сам он от него не пересоздаётся. */
  const loaded = useRef({ range, removed });

  useEffect(() => {
    loaded.current = { range, removed };
  }, [range, removed]);

  const isLoaded = useCallback((seq: number) => {
    const { range: current, removed: hidden } = loaded.current;

    return seq >= current.from && seq < current.to && !hidden.includes(seq);
  }, []);

  return {
    ...feed,
    isLatest,
    isLoading: older.isLoading || newer.isLoading,
    loadOlder,
    loadNewer,
    openAround,
    openLatest,
    isLoaded,
    append,
    update,
    remove,
    removedCount: removed.length,
    restore,
  };
};
