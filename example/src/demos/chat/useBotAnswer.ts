import { useCallback, useEffect, useRef, useState } from "react";

import { BOT_AUTHOR, createWords, OWN_AUTHOR } from "./chat-message";
import type { IChatFeedModel } from "./useChatFeed";

/** Бот «думает» до первого слова, мс. */
const THINKING_MS = 700;
/** Раз во сколько приходит порция: на каждый токен замер окупался бы реже. */
const CHUNK_MS = 80;
const WORDS_PER_CHUNK = 3;

export interface IBotAnswer {
  isStreaming: boolean;
  ask: () => void;
  stop: () => void;
}

/** Ответ бота: растёт порциями в одном и том же сообщении. */
export const useBotAnswer = (
  { append, update }: Pick<IChatFeedModel, "append" | "update">,
  wordCount: number,
): IBotAnswer => {
  const [isStreaming, setStreaming] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const active = useRef<number | undefined>(undefined);

  const stop = useCallback(() => {
    clearTimeout(timer.current);

    const seq = active.current;

    active.current = undefined;
    setStreaming(false);
    // Дописанный ответ остаётся развёрнутым: сворачивать прочитанное на глазах
    // незачем.
    if (seq !== undefined)
      update(seq, { isExpanded: true, isStreaming: false });
  }, [update]);

  useEffect(() => () => clearTimeout(timer.current), []);

  const ask = useCallback(() => {
    stop();

    const question = append([
      {
        author: OWN_AUTHOR,
        delivery: "read",
        mediaRatio: undefined,
        own: true,
        reactions: undefined,
        text: "Расскажи подробнее",
      },
      {
        author: BOT_AUTHOR,
        isStreaming: true,
        mediaRatio: undefined,
        reactions: undefined,
        text: "…",
      },
    ]);
    const answer = question + 1;
    const words = createWords(answer, wordCount);
    let shown = 0;

    const step = () => {
      shown = Math.min(words.length, shown + WORDS_PER_CHUNK);
      update(answer, { text: words.slice(0, shown).join(" ") });
      if (shown === words.length) stop();
      else timer.current = setTimeout(step, CHUNK_MS);
    };

    active.current = answer;
    setStreaming(true);
    timer.current = setTimeout(step, THINKING_MS);
  }, [append, stop, update, wordCount]);

  return { isStreaming, ask, stop };
};
