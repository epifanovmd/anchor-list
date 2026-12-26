/** Состояние отправки своего сообщения. */
export type MessageDelivery = "sending" | "sent" | "read";

/** Сообщение чата, каким его знает сервер. */
export interface IChatMessage {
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
  isEdited?: boolean;
  delivery?: MessageDelivery;
  /** Ответ бота ещё пишется. */
  isStreaming?: boolean;
  /** Длинный текст показан целиком. */
  isExpanded?: boolean;
}

export const OWN_AUTHOR = "Я";
export const BOT_AUTHOR = "Бот";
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
/** Длиннее — сворачивается. */
const COLLAPSE_FROM = 180;

/** Свёрнутое сообщение показывает столько строк. */
export const COLLAPSED_LINES = 4;

/** Псевдослучайное, но повторяемое число: прогоны сравнимы между собой. */
const hash = (value: number): number =>
  Math.abs(Math.floor(Math.sin(value * 12.9898 + 4.1414) * 43758.5453)) %
  1000003;

/** Номер серии реплик одного автора. */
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

/** Повторяемый текст из `count` слов. */
export const createWords = (seed: number, count: number): string[] =>
  Array.from(
    { length: count },
    (_, index) => WORDS[(seed + index * 7) % WORDS.length]!,
  );

const dayOf = (seq: number): number => Math.floor(seq / MESSAGES_PER_DAY);

const timeOf = (seq: number): string => {
  const minutes = 9 * 60 + (seq % MESSAGES_PER_DAY) * 13;
  const pad = (value: number) => String(value).padStart(2, "0");

  return `${pad(Math.floor(minutes / 60))}:${pad(minutes % 60)}`;
};

/** Сообщение истории: одно и то же при каждой загрузке. */
export const createHistoryMessage = (seq: number): IChatMessage => {
  const seed = hash(seq);
  const run = hash(runOf(seq) + 77);
  const own = run % 4 === 0;

  return {
    seq,
    author: own ? OWN_AUTHOR : AUTHORS[run % AUTHORS.length]!,
    own,
    text: createWords(seed, 1 + (seed % (seed % 5 === 0 ? 45 : 14))).join(" "),
    day: dayOf(seq),
    time: timeOf(seq),
    mediaRatio: seed % 11 === 0 ? 0.7 + (seed % 8) / 10 : undefined,
    replyTo: seed % 9 === 0 && seq > 200 ? seq - 3 - (seed % 150) : undefined,
    reactions: seed % 13 === 0 ? [EMOJI[seed % EMOJI.length]!] : undefined,
    delivery: own ? "read" : undefined,
  };
};

/** Сообщение, появившееся, пока чат открыт: чужое и текстовое, если не сказано иное. */
export const createLiveMessage = (
  seq: number,
  day: number,
  overrides: Partial<IChatMessage> = {},
): IChatMessage => ({
  ...createHistoryMessage(seq),
  own: false,
  author: AUTHORS[hash(runOf(seq) + 5) % AUTHORS.length]!,
  delivery: undefined,
  replyTo: undefined,
  day,
  ...overrides,
});

/** Последний день истории: в него встают живые сообщения. */
export const getLastDay = (historyLength: number): number =>
  dayOf(Math.max(0, historyLength - 1));

export const isCollapsible = ({ text, isStreaming }: IChatMessage): boolean =>
  !isStreaming && text.length > COLLAPSE_FROM;

export const messageKey = (seq: number): string => `m${seq}`;
