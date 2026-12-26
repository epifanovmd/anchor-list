import type { IListSettings, ISettingsSection } from "../../settings";
import { LIST_DEFAULTS, LIST_SECTION } from "../../settings";

export interface IStickySettings extends IListSettings {
  hasDays: boolean;
  topOffset: number;
  hasAvatars: boolean;
  hasOverlay: boolean;
  hasGroupLimits: boolean;
  bottomPanel: number;
}

export const STICKY_DEFAULTS: IStickySettings = {
  ...LIST_DEFAULTS,
  // Строки успевают уточнить оценку до входа в кадр и на быстром броске.
  drawDistance: 600,
  hasDays: true,
  topOffset: 0,
  hasAvatars: true,
  hasOverlay: true,
  hasGroupLimits: true,
  bottomPanel: 0,
};

export const STICKY_SECTIONS: readonly ISettingsSection<IStickySettings>[] = [
  {
    title: "Верхняя кромка: строка целиком",
    fields: [
      {
        kind: "toggle",
        key: "hasDays",
        title: "Даты прилипают",
        hint: "Следующая выталкивает прежнюю",
      },
      {
        kind: "choice",
        key: "topOffset",
        title: "Панель сверху, pt",
        options: [
          { value: 0, title: "Нет" },
          { value: 44, title: "44" },
          { value: 96, title: "96" },
        ],
      },
    ],
  },
  {
    title: "Нижняя кромка: часть строки",
    fields: [
      {
        kind: "toggle",
        key: "hasAvatars",
        title: "Аватары прилипают",
        hint: "Сообщение стоит, едет только аватар",
      },
      {
        kind: "toggle",
        key: "hasGroupLimits",
        title: "Не выше своей группы",
        hint: "groupStarts",
      },
      {
        kind: "toggle",
        key: "hasOverlay",
        title: "Копия в слое поверх списка",
        hint: "Без неё у кромки возможно дрожание",
      },
      {
        kind: "choice",
        key: "bottomPanel",
        title: "Панель снизу, pt",
        options: [
          { value: 0, title: "Нет" },
          { value: 80, title: "80" },
          { value: 240, title: "240" },
        ],
      },
    ],
  },
  LIST_SECTION,
];
