import type { AnchorListSnapAlign } from "@epifanovmd/anchor-list";

import type { IListSettings, ISettingsSection } from "../../settings";
import { LIST_DEFAULTS, LIST_SECTION } from "../../settings";

export interface IRailSettings extends IListSettings {
  /** К чему притягивается лента после броска. */
  snapTo: "none" | "item" | "month";
  snapAlign: AnchorListSnapAlign;
  isOneAtATime: boolean;
  snapToStart: boolean;
  snapToEnd: boolean;
  holdPosition: boolean;
  hasKnownWidths: boolean;
  isPaged: boolean;
  hasMonths: boolean;
  hasTags: boolean;
  gap: number;
}

export const RAIL_DEFAULTS: IRailSettings = {
  ...LIST_DEFAULTS,
  drawDistance: 600,
  snapTo: "none",
  snapAlign: "start",
  isOneAtATime: false,
  snapToStart: true,
  snapToEnd: true,
  holdPosition: true,
  hasKnownWidths: false,
  isPaged: true,
  hasMonths: true,
  hasTags: true,
  gap: 8,
};

export const RAIL_SECTIONS: readonly ISettingsSection<IRailSettings>[] = [
  {
    title: "Притяжение после броска",
    fields: [
      {
        kind: "choice",
        key: "snapTo",
        title: "К чему",
        options: [
          { value: "none", title: "Нет" },
          { value: "item", title: "К карточке" },
          { value: "month", title: "К месяцу" },
        ],
      },
      {
        kind: "choice",
        key: "snapAlign",
        title: "Где встаёт",
        options: [
          { value: "start", title: "Слева" },
          { value: "center", title: "По центру" },
          { value: "end", title: "Справа" },
        ],
      },
      {
        kind: "toggle",
        key: "isOneAtATime",
        title: "Не дальше одной за бросок",
      },
      { kind: "toggle", key: "snapToStart", title: "Начало — тоже точка" },
      { kind: "toggle", key: "snapToEnd", title: "Конец — тоже точка" },
    ],
  },
  {
    title: "Подгрузка",
    fields: [
      { kind: "toggle", key: "isPaged", title: "Подгружать с обеих сторон" },
      {
        kind: "toggle",
        key: "holdPosition",
        title: "Удерживать позицию",
        hint: "Без этого подгрузка слева сдвигает ленту",
      },
    ],
  },
  {
    title: "Прилипание",
    fields: [
      { kind: "toggle", key: "hasMonths", title: "Месяцы слева" },
      { kind: "toggle", key: "hasTags", title: "Метки групп справа" },
    ],
  },
  {
    title: "Карточки",
    fields: [
      {
        kind: "toggle",
        key: "hasKnownWidths",
        title: "Ширины известны заранее",
        hint: "getFixedItemSize вместо замера",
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
  LIST_SECTION,
];
