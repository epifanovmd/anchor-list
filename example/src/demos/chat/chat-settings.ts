import type { AnchorListInitialScroll } from "@epifanovmd/anchor-list";

import type { IListSettings, ISettingsSection } from "../../settings";
import { LIST_DEFAULTS, LIST_SECTION } from "../../settings";

/** Всё, что меняет поведение чата. */
export interface IChatSettings extends IListSettings {
  historyLength: number;
  startAt: "end" | "unread" | "start";
  stickToEnd: boolean;
  isStickAnimated: boolean;
  stickThreshold: number;
  alignItemsAtEnd: boolean;
  holdData: boolean;
  holdSize: boolean;
  resizeMs: number;
  answerWords: number;
  hasStickyDays: boolean;
  hasStickyAvatars: boolean;
  hasKeyboardInset: boolean;
  isInsetSmooth: boolean;
  isJumpAnimated: boolean;
  isJumpHighlighted: boolean;
  jumpPosition: number;
  liveIntervalMs: number;
  loadDelayMs: number;
  preloadScreens: number;
}

export const CHAT_DEFAULTS: IChatSettings = {
  ...LIST_DEFAULTS,
  historyLength: 20000,
  startAt: "end",
  stickToEnd: true,
  isStickAnimated: true,
  stickThreshold: 0.1,
  alignItemsAtEnd: true,
  holdData: true,
  holdSize: true,
  resizeMs: 250,
  answerWords: 110,
  hasStickyDays: true,
  hasStickyAvatars: true,
  hasKeyboardInset: true,
  isInsetSmooth: true,
  isJumpAnimated: true,
  isJumpHighlighted: true,
  jumpPosition: 0.5,
  liveIntervalMs: 1500,
  loadDelayMs: 350,
  preloadScreens: 3,
};

export const CHAT_SECTIONS: readonly ISettingsSection<IChatSettings>[] = [
  {
    title: "Открытие",
    fields: [
      {
        kind: "choice",
        key: "historyLength",
        title: "Сообщений в переписке",
        options: [
          { value: 0, title: "Пусто" },
          { value: 3, title: "3" },
          { value: 60, title: "60" },
          { value: 20000, title: "20 000" },
        ],
      },
      {
        kind: "choice",
        key: "startAt",
        title: "Открывать",
        options: [
          { value: "end", title: "В конце" },
          { value: "unread", title: "На непрочитанном" },
          { value: "start", title: "Сверху" },
        ],
      },
    ],
  },
  {
    title: "Конец ленты",
    fields: [
      {
        kind: "toggle",
        key: "stickToEnd",
        title: "Прилипать к новым сообщениям",
        hint: "maintainScrollAtEnd",
      },
      { kind: "toggle", key: "isStickAnimated", title: "Доезжать плавно" },
      {
        kind: "choice",
        key: "stickThreshold",
        title: "Считать концом за, экранов",
        options: [
          { value: 0.01, title: "0,01" },
          { value: 0.1, title: "0,1" },
          { value: 0.5, title: "0,5" },
        ],
      },
      {
        kind: "toggle",
        key: "alignItemsAtEnd",
        title: "Прижимать короткий чат к низу",
      },
    ],
  },
  {
    title: "Удержание позиции",
    fields: [
      { kind: "toggle", key: "holdData", title: "При вставке и удалении" },
      { kind: "toggle", key: "holdSize", title: "При изменении высоты" },
    ],
  },
  {
    title: "Рост сообщений",
    fields: [
      {
        kind: "choice",
        key: "resizeMs",
        title: "Плавная смена размера, мс",
        options: [
          { value: 0, title: "Нет" },
          { value: 150, title: "150" },
          { value: 250, title: "250" },
          { value: 600, title: "600" },
        ],
      },
      {
        kind: "choice",
        key: "answerWords",
        title: "Слов в ответе бота",
        options: [
          { value: 20, title: "20" },
          { value: 110, title: "110" },
          { value: 400, title: "400" },
        ],
      },
    ],
  },
  {
    title: "Прилипание у кромок",
    fields: [
      { kind: "toggle", key: "hasStickyDays", title: "Даты сверху" },
      { kind: "toggle", key: "hasStickyAvatars", title: "Аватары снизу" },
    ],
  },
  {
    title: "Клавиатура и поле ввода",
    fields: [
      {
        kind: "toggle",
        key: "hasKeyboardInset",
        title: "Поднимать ленту с клавиатурой",
        hint: "Без этого сообщения уходят под неё",
      },
      {
        kind: "toggle",
        key: "isInsetSmooth",
        title: "Плавно менять отступ с высотой поля",
      },
    ],
  },
  {
    title: "Переход к ответу",
    fields: [
      { kind: "toggle", key: "isJumpAnimated", title: "Ехать, а не прыгать" },
      { kind: "toggle", key: "isJumpHighlighted", title: "Подсвечивать цель" },
      {
        kind: "choice",
        key: "jumpPosition",
        title: "Где встаёт сообщение",
        options: [
          { value: 0, title: "Сверху" },
          { value: 0.5, title: "По центру" },
          { value: 1, title: "Снизу" },
        ],
      },
    ],
  },
  {
    title: "Сеть",
    fields: [
      {
        kind: "choice",
        key: "liveIntervalMs",
        title: "Живое сообщение раз в, мс",
        options: [
          { value: 200, title: "200" },
          { value: 500, title: "500" },
          { value: 1500, title: "1500" },
          { value: 4000, title: "4000" },
        ],
      },
      {
        kind: "choice",
        key: "loadDelayMs",
        title: "Ответ сервера, мс",
        options: [
          { value: 0, title: "0" },
          { value: 350, title: "350" },
          { value: 2000, title: "2000" },
        ],
      },
      {
        kind: "choice",
        key: "preloadScreens",
        title: "Просить страницу за, экранов",
        options: [
          { value: 0.5, title: "0,5" },
          { value: 1, title: "1" },
          { value: 3, title: "3" },
        ],
      },
    ],
  },
  LIST_SECTION,
];

/** Настройки, которым нужен новый список: на живом они не применяются. */
export const getChatListKey = ({
  historyLength,
  startAt,
  recycleItems,
  resizeMs,
}: IChatSettings): string =>
  [historyLength, startAt, recycleItems, resizeMs > 0].join();

const INITIAL_SCROLLS: Record<
  IChatSettings["startAt"],
  AnchorListInitialScroll | undefined
> = {
  end: { type: "end" },
  start: undefined,
  unread: { type: "key", key: "unread" },
};

/** Ссылка на вариант постоянна: список не считает её новой просьбой. */
export const getInitialScroll = ({
  startAt,
}: IChatSettings): AnchorListInitialScroll | undefined =>
  INITIAL_SCROLLS[startAt];
