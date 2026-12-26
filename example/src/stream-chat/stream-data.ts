/** Сообщение чата с ботом. */
export interface IStreamMessage {
  id: string;
  own: boolean;
  text: string;
  /**
   * День сообщения.
   *
   * Свой, а не по номеру в ленте: иначе вставка посреди чата перекидывала бы
   * разделители ниже неё через соседние сообщения.
   */
  day: number;
  /** Ответ ещё пишется. */
  isStreaming?: boolean;
  /** Длинный текст показан целиком. */
  isExpanded?: boolean;
}

export type StreamRowData =
  | { type: "day"; key: string; title: string }
  | { type: "message"; key: string; message: IStreamMessage };

const WORDS =
  "список держит на месте строку а не экран поэтому растущий ответ не толкает то что вы читаете новая порция текста меняет высоту раскладка сразу итоговая а картинка доезжает до неё плавно на потоке интерфейса соседние сообщения едут вместе и ничего не дрожит".split(
    " ",
  );

/** Повторяемый текст: прогоны сравнимы между собой. */
export const createWords = (seed: number, count: number): string[] =>
  Array.from(
    { length: count },
    (_, index) => WORDS[(seed * 5 + index * 7) % WORDS.length]!,
  );

/** Свёрнутое сообщение показывает столько строк. */
export const COLLAPSED_LINES = 4;
/** Длиннее — сворачивается. */
export const COLLAPSE_FROM = 260;

export const isCollapsible = ({ own, text, isStreaming }: IStreamMessage) =>
  !own && !isStreaming && text.length > COLLAPSE_FROM;

const MESSAGES_PER_DAY = 12;

export const createHistory = (count: number): IStreamMessage[] =>
  Array.from({ length: count }, (_, index) => {
    const own = index % 2 === 0;

    return {
      id: `h${index}`,
      own,
      day: Math.floor(index / MESSAGES_PER_DAY),
      text: createWords(
        index,
        own ? 3 + (index % 6) : 12 + ((index * 13) % 70),
      ).join(" "),
    };
  });

const rowCache = new WeakMap<IStreamMessage, StreamRowData>();

/** Строка неизменного сообщения — та же ссылка: список разбирает только новое. */
const toRow = (message: IStreamMessage): StreamRowData => {
  const cached = rowCache.get(message);

  if (cached) return cached;

  const row: StreamRowData = { type: "message", key: message.id, message };

  rowCache.set(message, row);

  return row;
};

const dayRows = new Map<number, StreamRowData>();

const toDay = (day: number): StreamRowData => {
  let row = dayRows.get(day);

  if (!row) {
    row = { type: "day", key: `d${day}`, title: `День ${day + 1}` };
    dayRows.set(day, row);
  }

  return row;
};

export interface IStreamFeed {
  rows: StreamRowData[];
  dayIndices: number[];
  /** Ответы бота: у каждого свой аватар, прилипающий к нижней кромке. */
  botIndices: number[];
}

export const buildStreamFeed = (
  messages: readonly IStreamMessage[],
): IStreamFeed => {
  const feed: IStreamFeed = { rows: [], dayIndices: [], botIndices: [] };

  messages.forEach((message, index) => {
    if (message.day !== messages[index - 1]?.day) {
      feed.dayIndices.push(feed.rows.length);
      feed.rows.push(toDay(message.day));
    }

    if (!message.own) feed.botIndices.push(feed.rows.length);
    feed.rows.push(toRow(message));
  });

  return feed;
};

export const streamRowKey = (row: StreamRowData): string => row.key;

export const streamRowType = (row: StreamRowData): string =>
  row.type === "day" ? "day" : row.message.own ? "own" : "bot";
