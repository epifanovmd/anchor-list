import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import type { IStreamFeed, IStreamMessage } from "./stream-data";
import { buildStreamFeed, createHistory, createWords } from "./stream-data";

const HISTORY_LENGTH = 40;
/** Бот «думает» до первого слова, мс. */
const THINKING_MS = 700;
/**
 * Раз во сколько приходит порция, мс.
 *
 * Токены копятся: обновлять данные на каждый — гонять замер и раскладку чаще,
 * чем это видно глазом.
 */
const CHUNK_MS = 80;
const WORDS_PER_CHUNK = 3;
const ANSWER_WORDS = 110;

export interface IStreamChat extends IStreamFeed {
  isStreaming: boolean;
  /** Вопрос и ответ на него, приходящий по частям. */
  ask: (words?: number) => void;
  stop: () => void;
  toggle: (id: string) => void;
  /** Удалить сообщение посреди экрана. */
  removeOne: () => void;
  /** Сообщение, пришедшее с опозданием: встаёт между видимыми. */
  insertOne: () => void;
  reset: (count?: number) => void;
}

/** Чат с ботом: ответ растёт порциями в одном и том же сообщении. */
export const useStreamChat = (): IStreamChat => {
  const [messages, setMessages] = useState<IStreamMessage[]>(() =>
    createHistory(HISTORY_LENGTH),
  );
  const [isStreaming, setStreaming] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const active = useRef<string>(undefined);
  const nextId = useRef(0);

  const patch = useCallback(
    (id: string, change: (message: IStreamMessage) => IStreamMessage) =>
      setMessages(current =>
        current.map(message => (message.id === id ? change(message) : message)),
      ),
    [],
  );

  const stop = useCallback(() => {
    if (timer.current !== undefined) clearTimeout(timer.current);

    const id = active.current;

    timer.current = undefined;
    active.current = undefined;
    setStreaming(false);
    if (id !== undefined) {
      // Дописанный ответ остаётся развёрнутым: сворачивать прочитанное на
      // глазах незачем.
      patch(id, message => ({
        ...message,
        isExpanded: true,
        isStreaming: false,
      }));
    }
  }, [patch]);

  useEffect(
    () => () => {
      if (timer.current !== undefined) clearTimeout(timer.current);
    },
    [],
  );

  const ask = useCallback(
    (count = ANSWER_WORDS) => {
      stop();

      const seq = nextId.current++;
      const id = `a${seq}`;
      const words = createWords(seq + 3, count);
      let shown = 0;

      active.current = id;
      setStreaming(true);
      setMessages(current => [
        ...current,
        { id: `q${seq}`, own: true, text: createWords(seq, 6).join(" ") },
        { id, own: false, text: "…", isStreaming: true },
      ]);

      const step = () => {
        shown = Math.min(words.length, shown + WORDS_PER_CHUNK);

        const text = words.slice(0, shown).join(" ");

        patch(id, message => ({ ...message, text }));

        if (shown === words.length) stop();
        else timer.current = setTimeout(step, CHUNK_MS);
      };

      timer.current = setTimeout(step, THINKING_MS);
    },
    [patch, stop],
  );

  const toggle = useCallback(
    (id: string) =>
      patch(id, message => ({ ...message, isExpanded: !message.isExpanded })),
    [patch],
  );

  const removeOne = useCallback(
    () =>
      setMessages(current =>
        current.filter((_, i) => i !== current.length - 3),
      ),
    [],
  );
  const insertOne = useCallback(() => {
    const seq = nextId.current++;

    setMessages(current => [
      ...current.slice(0, -2),
      {
        id: `i${seq}`,
        own: seq % 2 === 0,
        text: createWords(seq, 9).join(" "),
      },
      ...current.slice(-2),
    ]);
  }, []);

  const reset = useCallback(
    (count = HISTORY_LENGTH) => {
      stop();
      setMessages(createHistory(count));
    },
    [stop],
  );

  const feed = useMemo(() => buildStreamFeed(messages), [messages]);

  return {
    ...feed,
    isStreaming,
    ask,
    stop,
    toggle,
    removeOne,
    insertOne,
    reset,
  };
};
