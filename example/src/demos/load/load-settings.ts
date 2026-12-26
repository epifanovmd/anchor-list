import type { IListSettings, ISettingsSection } from "../../settings";
import { LIST_DEFAULTS, LIST_SECTION } from "../../settings";

export interface ILoadSettings extends IListSettings {
  itemCount: number;
  /** Сколько занимает рендер одной строки, мс. */
  renderCostMs: number;
  hasKnownHeights: boolean;
  hasStickyDays: boolean;
  isPaged: boolean;
  /** Скорость автопрокрутки, экранов за бросок. */
  flingScreens: number;
}

export const LOAD_DEFAULTS: ILoadSettings = {
  ...LIST_DEFAULTS,
  itemCount: 1000,
  renderCostMs: 0,
  hasKnownHeights: false,
  hasStickyDays: true,
  isPaged: true,
  flingScreens: 4,
};

export const LOAD_SECTIONS: readonly ISettingsSection<ILoadSettings>[] = [
  {
    title: "Нагрузка",
    fields: [
      {
        kind: "choice",
        key: "itemCount",
        title: "Строк",
        options: [
          { value: 100, title: "100" },
          { value: 1000, title: "1000" },
          { value: 10000, title: "10 000" },
          { value: 50000, title: "50 000" },
        ],
      },
      {
        kind: "choice",
        key: "renderCostMs",
        title: "Рендер строки, мс",
        options: [
          { value: 0, title: "0" },
          { value: 2, title: "2" },
          { value: 4, title: "4" },
          { value: 10, title: "10" },
        ],
      },
      {
        kind: "toggle",
        key: "hasKnownHeights",
        title: "Высоты известны заранее",
        hint: "getFixedItemSize вместо замера",
      },
      { kind: "toggle", key: "hasStickyDays", title: "Даты прилипают" },
      { kind: "toggle", key: "isPaged", title: "Подгружать с обеих сторон" },
    ],
  },
  {
    title: "Автопрокрутка",
    fields: [
      {
        kind: "choice",
        key: "flingScreens",
        title: "Экранов в секунду",
        options: [
          { value: 1, title: "1" },
          { value: 4, title: "4" },
          { value: 10, title: "10" },
          { value: 25, title: "25" },
        ],
      },
    ],
  },
  LIST_SECTION,
];
