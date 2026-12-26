import type { IListSettings, ISettingsSection } from "../../settings";
import { LIST_DEFAULTS, LIST_SECTION } from "../../settings";

/** Всё, от чего зависит удержание позиции. */
export interface IHoldSettings extends IListSettings {
  holdData: boolean;
  holdSize: boolean;
  /** Опорой может стать только чётная строка. */
  isAnchorLimited: boolean;
  stickToEnd: boolean;
  isStickAnimated: boolean;
  alignItemsAtEnd: boolean;
  resizeMs: number;
  hasKnownHeights: boolean;
  estimatedItemSize: number;
  gap: number;
  historyLength: number;
  isPaged: boolean;
  loadDelayMs: number;
}

export const HOLD_DEFAULTS: IHoldSettings = {
  ...LIST_DEFAULTS,
  holdData: true,
  holdSize: true,
  isAnchorLimited: false,
  stickToEnd: true,
  isStickAnimated: true,
  alignItemsAtEnd: true,
  resizeMs: 0,
  hasKnownHeights: false,
  estimatedItemSize: 92,
  gap: 8,
  historyLength: 200,
  isPaged: false,
  loadDelayMs: 700,
};

export const HOLD_SECTIONS: readonly ISettingsSection<IHoldSettings>[] = [
  {
    title: "Удержание",
    fields: [
      {
        kind: "toggle",
        key: "holdData",
        title: "При вставке и удалении",
        hint: "maintainVisibleContentPosition.data",
      },
      {
        kind: "toggle",
        key: "holdSize",
        title: "При изменении высоты",
        hint: "maintainVisibleContentPosition.size",
      },
      {
        kind: "toggle",
        key: "isAnchorLimited",
        title: "Держаться только за чётные строки",
        hint: "shouldRestorePosition",
      },
    ],
  },
  {
    title: "Конец списка",
    fields: [
      {
        kind: "toggle",
        key: "stickToEnd",
        title: "Прилипать к концу",
        hint: "У конца на месте стоит низ, а не верх",
      },
      {
        kind: "toggle",
        key: "isStickAnimated",
        title: "Доезжать до конца плавно",
      },
      {
        kind: "toggle",
        key: "alignItemsAtEnd",
        title: "Прижимать короткий список к низу",
      },
    ],
  },
  {
    title: "Строки",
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
        kind: "toggle",
        key: "hasKnownHeights",
        title: "Высоты известны заранее",
        hint: "getFixedItemSize вместо замера",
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
      {
        kind: "choice",
        key: "gap",
        title: "Зазор, pt",
        options: [
          { value: 0, title: "0" },
          { value: 8, title: "8" },
          { value: 24, title: "24" },
        ],
      },
    ],
  },
  {
    title: "Данные",
    fields: [
      {
        kind: "choice",
        key: "historyLength",
        title: "Строк на старте",
        options: [
          { value: 0, title: "0" },
          { value: 3, title: "3" },
          { value: 200, title: "200" },
          { value: 5000, title: "5000" },
        ],
      },
      {
        kind: "toggle",
        key: "isPaged",
        title: "Подгружать с обеих сторон",
        hint: "По 20 строк у каждой кромки",
      },
      {
        kind: "choice",
        key: "loadDelayMs",
        title: "Ответ сервера, мс",
        options: [
          { value: 0, title: "0" },
          { value: 700, title: "700" },
          { value: 2500, title: "2500" },
        ],
      },
    ],
  },
  LIST_SECTION,
];

/**
 * Настройки, которые живой список не меняет: они требуют нового.
 *
 * Объявленная высота, например, обратно в оценочную не превращается.
 */
export const getHoldListKey = ({
  hasKnownHeights,
  estimatedItemSize,
  recycleItems,
  resizeMs,
  historyLength,
}: IHoldSettings): string =>
  [
    hasKnownHeights,
    estimatedItemSize,
    recycleItems,
    resizeMs > 0,
    historyLength,
  ].join();
