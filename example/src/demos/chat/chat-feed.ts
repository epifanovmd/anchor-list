import type { IChatMessage } from "./chat-message";
import { messageKey } from "./chat-message";

/** Строка списка: сообщение, дата или граница непрочитанного. */
export type ChatFeedRowData =
  | {
      type: "message";
      key: string;
      message: IChatMessage;
      /** Первое сообщение группы: над ним имя автора. */
      isGroupHead: boolean;
      /** Последнее сообщение группы: у чужого рядом с ним аватар. */
      isGroupTail: boolean;
    }
  | { type: "day"; key: string; title: string }
  | { type: "unread"; key: string };

/** Строки и якоря прилипания, посчитанные по ним. */
export interface IChatFeed {
  rows: ChatFeedRowData[];
  dayIndices: number[];
  avatarIndices: number[];
  /** Первая строка группы для каждого аватара; параллельно `avatarIndices`. */
  groupStarts: number[];
}

const dayTitle = (day: number): string => `День ${day + 1}`;

/**
 * Прежняя строка, если она не изменилась.
 *
 * Список узнаёт неизменные строки по ссылке: новый объект на каждое сообщение
 * заставлял бы его перерисовывать и разбирать всю ленту.
 */
const reuse = (
  cache: Map<string, ChatFeedRowData>,
  next: ChatFeedRowData,
): ChatFeedRowData => {
  const previous = cache.get(next.key);
  const isSame =
    previous !== undefined &&
    (next.type === "message" && previous.type === "message"
      ? previous.message === next.message &&
        previous.isGroupHead === next.isGroupHead &&
        previous.isGroupTail === next.isGroupTail
      : previous.type === next.type);

  if (isSame) return previous;

  cache.set(next.key, next);

  return next;
};

/** Группа рвётся на смене автора, дня и на границе непрочитанного. */
const breaksGroup = (
  before: IChatMessage | undefined,
  after: IChatMessage | undefined,
  unreadFrom: number | undefined,
): boolean =>
  before === undefined ||
  after === undefined ||
  before.author !== after.author ||
  before.day !== after.day ||
  after.seq === unreadFrom;

/** Сообщения — в строки с датами, группами и границей непрочитанного. */
export const buildChatFeed = (
  messages: readonly IChatMessage[],
  unreadFrom: number | undefined,
  cache: Map<string, ChatFeedRowData>,
  /**
   * Сообщение перед загруженным куском.
   *
   * Без него первое сообщение куска выглядело бы началом группы — с именем
   * автора, — а с приходом истории имя пропадало бы, и лента вздрагивала на
   * его высоту.
   */
  before?: IChatMessage,
): IChatFeed => {
  const feed: IChatFeed = {
    rows: [],
    dayIndices: [],
    avatarIndices: [],
    groupStarts: [],
  };
  let groupStart = 0;

  messages.forEach((message, index) => {
    const previous = messages[index - 1];
    const next = messages[index + 1];

    if (previous?.day !== message.day) {
      feed.dayIndices.push(feed.rows.length);
      feed.rows.push(
        reuse(cache, {
          type: "day",
          key: `d${message.day}`,
          title: dayTitle(message.day),
        }),
      );
    }

    if (message.seq === unreadFrom) {
      feed.rows.push(reuse(cache, { type: "unread", key: "unread" }));
    }

    const isGroupHead = breaksGroup(previous ?? before, message, unreadFrom);
    const isGroupTail = breaksGroup(message, next, unreadFrom);

    if (isGroupHead) groupStart = feed.rows.length;

    if (isGroupTail && !message.own) {
      feed.avatarIndices.push(feed.rows.length);
      feed.groupStarts.push(groupStart);
    }

    feed.rows.push(
      reuse(cache, {
        type: "message",
        key: messageKey(message.seq),
        message,
        isGroupHead,
        isGroupTail,
      }),
    );
  });

  return feed;
};

export const chatRowKey = (row: ChatFeedRowData): string => row.key;

/**
 * Тип строки для переработки.
 *
 * Хвост группы в тип не входит: живое сообщение того же автора делает прежний
 * хвост обычной строкой, и смена типа перемонтировала бы её на глазах.
 */
export const chatRowType = (row: ChatFeedRowData): string => {
  if (row.type !== "message") return row.type;
  const side = row.message.own ? "own" : "in";

  return row.message.mediaRatio === undefined ? side : `${side}-media`;
};

/** Внутри группы пузыри стоят тесно, между группами — просторнее. */
export const chatRowGap = (row: ChatFeedRowData): number =>
  row.type === "message" && !row.isGroupHead ? 2 : 8;

export const AVATAR_SIZE = 34;
export const ESTIMATED_ROW_SIZE = 72;
