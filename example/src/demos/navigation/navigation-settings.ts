import type { AnchorListInitialScroll } from "@epifanovmd/anchor-list";

import type { IListSettings, ISettingsSection } from "../../settings";
import { LIST_DEFAULTS, LIST_SECTION } from "../../settings";
import { listMemory } from "./list-memory";

/** Как выглядит подсветка: решает строка, а не список. */
export type HighlightStyle = "background" | "outline" | "pulse";

/** Чем адресуется цель перехода. */
export type JumpTarget = "key" | "index" | "offset";

export interface INavigationSettings extends IListSettings {
  target: JumpTarget;
  isAnimated: boolean;
  viewPosition: number;
  viewOffset: number;
  isHighlighted: boolean;
  highlightStyle: HighlightStyle;
  highlightMs: number;
  startAt: "saved" | "start" | "middle" | "end" | "offset";
  isStartHighlighted: boolean;
  hasSizeCache: boolean;
  hasKnownHeights: boolean;
  estimatedItemSize: number;
  hasEndSpace: boolean;
}

export const NAVIGATION_DEFAULTS: INavigationSettings = {
  ...LIST_DEFAULTS,
  target: "key",
  isAnimated: true,
  viewPosition: 0,
  viewOffset: 0,
  isHighlighted: true,
  highlightStyle: "background",
  highlightMs: 1200,
  startAt: "saved",
  isStartHighlighted: false,
  hasSizeCache: true,
  hasKnownHeights: false,
  estimatedItemSize: 92,
  hasEndSpace: false,
};

export const NAVIGATION_SECTIONS: readonly ISettingsSection<INavigationSettings>[] =
  [
    {
      title: "Переход",
      fields: [
        {
          kind: "choice",
          key: "target",
          title: "Адресовать",
          options: [
            { value: "key", title: "Ключом" },
            { value: "index", title: "Индексом" },
            { value: "offset", title: "Смещением" },
          ],
        },
        {
          kind: "toggle",
          key: "isAnimated",
          title: "Ехать, а не прыгать",
          hint: "К далёкой цели — прыжок и доезд",
        },
        {
          kind: "choice",
          key: "viewPosition",
          title: "Где встаёт строка",
          options: [
            { value: 0, title: "Сверху" },
            { value: 0.5, title: "По центру" },
            { value: 1, title: "Снизу" },
          ],
        },
        {
          kind: "choice",
          key: "viewOffset",
          title: "Поправка к месту, pt",
          options: [
            { value: -40, title: "−40" },
            { value: 0, title: "0" },
            { value: 40, title: "40" },
          ],
        },
        {
          kind: "toggle",
          key: "hasEndSpace",
          title: "Место под последние строки",
          hint: "anchoredEndSpace: любая встаёт к верху",
        },
      ],
    },
    {
      title: "Подсветка цели",
      fields: [
        { kind: "toggle", key: "isHighlighted", title: "Подсвечивать" },
        {
          kind: "choice",
          key: "highlightStyle",
          title: "Вид",
          options: [
            { value: "background", title: "Фон" },
            { value: "outline", title: "Рамка" },
            { value: "pulse", title: "Пульс" },
          ],
        },
        {
          kind: "choice",
          key: "highlightMs",
          title: "Держать, мс",
          options: [
            { value: 300, title: "300" },
            { value: 1200, title: "1200" },
            { value: 4000, title: "4000" },
          ],
        },
      ],
    },
    {
      title: "Открытие списка",
      fields: [
        {
          kind: "choice",
          key: "startAt",
          title: "Начальное место",
          options: [
            { value: "saved", title: "Где был" },
            { value: "start", title: "Верх" },
            { value: "middle", title: "№ 500" },
            { value: "offset", title: "2000 pt" },
            { value: "end", title: "Конец" },
          ],
        },
        {
          kind: "toggle",
          key: "isStartHighlighted",
          title: "Подсветить строку при открытии",
        },
        {
          kind: "toggle",
          key: "hasSizeCache",
          title: "Помнить размеры строк",
          hint: "sizeCache: повторное открытие без замеров",
        },
        {
          kind: "toggle",
          key: "hasKnownHeights",
          title: "Высоты известны заранее",
          hint: "getFixedItemSize",
        },
        {
          kind: "choice",
          key: "estimatedItemSize",
          title: "Оценка высоты, pt (настоящие — 56–160)",
          options: [
            { value: 30, title: "30" },
            { value: 92, title: "92" },
            { value: 300, title: "300" },
          ],
        },
      ],
    },
    LIST_SECTION,
  ];

const START_INDEX = 500;
const START_OFFSET = 2000;

/** Стартовая позиция; читается один раз — к первому рендеру списка. */
export const createInitialScroll = ({
  startAt,
  isStartHighlighted: highlight,
}: INavigationSettings): AnchorListInitialScroll | undefined => {
  const { anchor } = listMemory;
  const middle = { type: "index", index: START_INDEX, highlight } as const;

  switch (startAt) {
    case "start":
      return undefined;
    case "middle":
      return middle;
    case "end":
      return { type: "end" };
    case "offset":
      return { type: "offset", offset: START_OFFSET };
    case "saved":
      // Первое открытие: возвращаться ещё некуда.
      return anchor ? { type: "anchor", anchor, highlight } : middle;
  }
};

/** Настройки, которым нужен новый список: на живом они не применяются. */
export const getNavigationListKey = ({
  hasSizeCache,
  hasKnownHeights,
  estimatedItemSize,
  recycleItems,
}: INavigationSettings): string =>
  [hasSizeCache, hasKnownHeights, estimatedItemSize, recycleItems].join();
