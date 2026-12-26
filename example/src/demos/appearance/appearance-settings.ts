import type { IListSettings, ISettingsSection } from "../../settings";
import { LIST_DEFAULTS, LIST_SECTION } from "../../settings";

export interface IAppearanceSettings extends IListSettings {
  itemCount: number;
  hasHeader: boolean;
  hasFooter: boolean;
  hasSeparators: boolean;
  gap: number;
  hasOwnGaps: boolean;
  edgeGap: number;
  padding: number;
  translate: number;
  comparesByValue: boolean;
  alignItemsAtEnd: boolean;
}

export const APPEARANCE_DEFAULTS: IAppearanceSettings = {
  ...LIST_DEFAULTS,
  itemCount: 200,
  hasHeader: true,
  hasFooter: true,
  hasSeparators: false,
  gap: 8,
  hasOwnGaps: false,
  edgeGap: 12,
  padding: 0,
  translate: 0,
  comparesByValue: true,
  alignItemsAtEnd: false,
};

export const APPEARANCE_SECTIONS: readonly ISettingsSection<IAppearanceSettings>[] =
  [
    {
      title: "Состав",
      fields: [
        {
          kind: "choice",
          key: "itemCount",
          title: "Строк",
          options: [
            { value: 0, title: "Пусто" },
            { value: 2, title: "2" },
            { value: 200, title: "200" },
          ],
        },
        { kind: "toggle", key: "hasHeader", title: "Шапка" },
        { kind: "toggle", key: "hasFooter", title: "Подвал" },
        { kind: "toggle", key: "hasSeparators", title: "Разделители строк" },
        {
          kind: "toggle",
          key: "alignItemsAtEnd",
          title: "Прижимать короткий список к низу",
        },
      ],
    },
    {
      title: "Отступы",
      fields: [
        {
          kind: "choice",
          key: "gap",
          title: "Между строками, pt",
          options: [
            { value: 0, title: "0" },
            { value: 8, title: "8" },
            { value: 24, title: "24" },
          ],
        },
        {
          kind: "toggle",
          key: "hasOwnGaps",
          title: "Каждая третья — дальше от соседней",
          hint: "getItemGap",
        },
        {
          kind: "choice",
          key: "edgeGap",
          title: "У шапки и подвала, pt",
          options: [
            { value: 0, title: "0" },
            { value: 12, title: "12" },
            { value: 40, title: "40" },
          ],
        },
        {
          kind: "choice",
          key: "padding",
          title: "Вокруг контента, pt",
          options: [
            { value: 0, title: "0" },
            { value: 16, title: "16" },
            { value: 40, title: "40" },
          ],
        },
        {
          kind: "choice",
          key: "translate",
          title: "Сдвиг всего списка, pt",
          options: [
            { value: 0, title: "0" },
            { value: 60, title: "60" },
          ],
        },
      ],
    },
    {
      title: "Перерисовка",
      fields: [
        {
          kind: "toggle",
          key: "comparesByValue",
          title: "Сравнивать строки по содержимому",
          hint: "itemsAreEqual: новый объект не перерисует строку",
        },
      ],
    },
    LIST_SECTION,
  ];
