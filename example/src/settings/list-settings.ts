import type { IAnchorListProps } from "@epifanovmd/anchor-list";

import type { ISettingsSection } from "./settings-schema";

/** Настройки, которые есть у любого списка и меняют его поведение. */
export interface IListSettings {
  recycleItems: boolean;
  drawDistance: number;
  scrollThrottleDistance: number;
  decelerationRate: "normal" | "fast";
  bounces: boolean;
  showsScrollIndicator: boolean;
}

export const LIST_DEFAULTS: IListSettings = {
  recycleItems: true,
  drawDistance: 250,
  scrollThrottleDistance: 24,
  decelerationRate: "normal",
  bounces: false,
  showsScrollIndicator: true,
};

/** Общая секция: подключается к настройкам каждого стенда. */
export const LIST_SECTION = {
  title: "Список",
  fields: [
    {
      kind: "toggle",
      key: "recycleItems",
      title: "Перерабатывать ячейки",
      hint: "Поддерево строки достаётся следующей того же типа",
    },
    {
      kind: "choice",
      key: "drawDistance",
      title: "Запас отрисовки, pt",
      options: [
        { value: 0, title: "0" },
        { value: 250, title: "250" },
        { value: 600, title: "600" },
        { value: 1200, title: "1200" },
      ],
    },
    {
      kind: "choice",
      key: "scrollThrottleDistance",
      title: "Шаг пересчёта на скролле, pt",
      options: [
        { value: 1, title: "1" },
        { value: 24, title: "24" },
        { value: 100, title: "100" },
      ],
    },
    {
      kind: "choice",
      key: "decelerationRate",
      title: "Замедление инерции",
      options: [
        { value: "normal", title: "Обычное" },
        { value: "fast", title: "Быстрое" },
      ],
    },
    {
      kind: "toggle",
      key: "bounces",
      title: "Резинка у кромок",
      hint: "Только iOS",
    },
    {
      kind: "toggle",
      key: "showsScrollIndicator",
      title: "Индикатор прокрутки",
    },
  ],
} as const satisfies ISettingsSection<IListSettings>;

/** Общие настройки в виде пропов списка. */
export const toListProps = ({
  recycleItems,
  drawDistance,
  scrollThrottleDistance,
  decelerationRate,
  bounces,
  showsScrollIndicator,
}: IListSettings): Pick<
  IAnchorListProps<unknown>,
  | "recycleItems"
  | "drawDistance"
  | "scrollThrottleDistance"
  | "decelerationRate"
  | "bounces"
  | "showsScrollIndicator"
> => ({
  recycleItems,
  drawDistance,
  scrollThrottleDistance,
  decelerationRate,
  bounces,
  showsScrollIndicator,
});
