/** Состояние отправки своего сообщения. */
export type LiveMessageStatus = "sending" | "sent" | "read";

/** Сообщение чата, каким его знает сервер. */
export interface ILiveMessage {
  /** Порядковый номер: он же место в переписке. */
  seq: number;
  author: string;
  own: boolean;
  text: string;
  /** Номер дня от начала переписки. */
  day: number;
  time: string;
  /** Отношение сторон вложения; без него сообщение текстовое. */
  mediaRatio?: number;
  replyTo?: number;
  reactions?: string[];
  edited?: boolean;
  status?: LiveMessageStatus;
}

/** Строка списка: сообщение, дата или граница непрочитанного. */
export type LiveChatRowData =
  | {
      type: "message";
      key: string;
      message: ILiveMessage;
      /** Первое сообщение группы: над ним имя автора. */
      isGroupHead: boolean;
      /** Последнее сообщение группы: у чужого рядом с ним аватар. */
      isGroupTail: boolean;
    }
  | { type: "day"; key: string; title: string }
  | { type: "unread"; key: string };

/** Строки и якоря прилипания, посчитанные по ним. */
export interface ILiveChatFeed {
  rows: LiveChatRowData[];
  dayIndices: number[];
  avatarIndices: number[];
  /** Первая строка группы для каждого аватара; параллельно `avatarIndices`. */
  groupStarts: number[];
}

export const OWN_AUTHOR = "Я";
const AUTHORS = ["Аня", "Борис", "Вера", "Глеб", "Дина"];
const WORDS =
  "привет смотри вчера собрали новый стенд списка и он держит место когда сверху приходит история давай проверим ещё раз на телефоне потом выложим сборку хорошо сделаю вечером спасибо отлично завтра созвон в десять".split(
    " ",
  );
const EMOJI = ["👍", "🔥", "😂", "❤️"];
/** Длины подряд идущих реплик одного автора. */
const RUNS = [3, 1, 4, 2, 5, 1, 2];
const RUNS_TOTAL = RUNS.reduce((sum, run) => sum + run, 0);
const MESSAGES_PER_DAY = 45;

/** Псевдослучайное, но повторяемое число: прогоны сравнимы между собой. */
const hash = (value: number): number =>
  Math.abs(Math.floor(Math.sin(value * 12.9898 + 4.1414) * 43758.5453)) %
  1000003;

const runOf = (seq: number): number => {
  const cycle = Math.floor(seq / RUNS_TOTAL);
  let rest = seq % RUNS_TOTAL;
  let run = 0;

  while (rest >= RUNS[run]!) {
    rest -= RUNS[run]!;
    run++;
  }

  return cycle * RUNS.length + run;
};

const sentence = (seed: number, count: number): string =>
  Array.from(
    { length: count },
    (_, index) => WORDS[(seed + index * 7) % WORDS.length]!,
  ).join(" ");

const timeOf = (seq: number): string => {
  const minutes = 9 * 60 + (seq % MESSAGES_PER_DAY) * 13;

  return `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(
    minutes % 60,
  ).padStart(2, "0")}`;
};

/** Сообщение истории: одно и то же при каждой загрузке. */
export const createServerMessage = (seq: number): ILiveMessage => {
  const seed = hash(seq);
  const run = hash(runOf(seq) + 77);
  const own = run % 4 === 0;

  return {
    seq,
    author: own ? OWN_AUTHOR : AUTHORS[run % AUTHORS.length]!,
    own,
    text: sentence(seed, 1 + (seed % (seed % 5 === 0 ? 45 : 14))),
    day: Math.floor(seq / MESSAGES_PER_DAY),
    time: timeOf(seq),
    mediaRatio: seed % 11 === 0 ? 0.7 + (seed % 8) / 10 : undefined,
    replyTo: seed % 9 === 0 && seq > 200 ? seq - 3 - (seed % 150) : undefined,
    reactions: seed % 13 === 0 ? [EMOJI[seed % EMOJI.length]!] : undefined,
    status: own ? "read" : undefined,
  };
};

/** Живое сообщение: пришло или отправлено, пока чат открыт. */
export const createLiveMessage = (
  seq: number,
  day: number,
  overrides: Partial<ILiveMessage> = {},
): ILiveMessage => ({
  ...createServerMessage(seq),
  own: false,
  author: AUTHORS[hash(runOf(seq) + 5) % AUTHORS.length]!,
  status: undefined,
  replyTo: undefined,
  day,
  ...overrides,
});

export const messageKey = (seq: number): string => `m${seq}`;

const dayTitle = (day: number): string => `День ${day + 1}`;

/**
 * Прежняя строка, если она не изменилась.
 *
 * Список узнаёт неизменные строки по ссылке: новый объект на каждое сообщение
 * заставлял бы его перерисовывать и разбирать всю ленту.
 */
const reuse = (
  cache: Map<string, LiveChatRowData>,
  next: LiveChatRowData,
): LiveChatRowData => {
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
  before: ILiveMessage | undefined,
  after: ILiveMessage | undefined,
  unreadFrom: number | undefined,
): boolean =>
  before === undefined ||
  after === undefined ||
  before.author !== after.author ||
  before.day !== after.day ||
  after.seq === unreadFrom;

/** Сообщения — в строки с датами, группами и границей непрочитанного. */
export const buildLiveFeed = (
  messages: readonly ILiveMessage[],
  unreadFrom: number | undefined,
  cache: Map<string, LiveChatRowData>,
  /**
   * Сообщение перед загруженным куском.
   *
   * Без него первое сообщение куска выглядело бы началом группы — с именем
   * автора, — а с приходом истории имя пропадало бы, и лента вздрагивала на
   * его высоту.
   */
  before?: ILiveMessage,
): ILiveChatFeed => {
  const feed: ILiveChatFeed = {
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

export const liveRowKey = (row: LiveChatRowData): string => row.key;

/**
 * Тип строки для переработки.
 *
 * Хвост группы в тип не входит: живое сообщение того же автора делает прежний
 * хвост обычной строкой, и смена типа перемонтировала бы её на глазах.
 */
export const liveRowType = (row: LiveChatRowData): string => {
  if (row.type !== "message") return row.type;
  const side = row.message.own ? "own" : "in";

  return row.message.mediaRatio === undefined ? side : `${side}-media`;
};

/** Внутри группы пузыри стоят тесно, между группами — просторнее. */
export const liveRowGap = (row: LiveChatRowData): number =>
  row.type === "message" && !row.isGroupHead ? 2 : 8;

export const LIVE_AVATAR_SIZE = 34;
export const LIVE_ESTIMATED_SIZE = 72;
