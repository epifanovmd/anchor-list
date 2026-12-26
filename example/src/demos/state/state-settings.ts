import type { IListSettings, ISettingsSection } from "../../settings";
import { LIST_DEFAULTS, LIST_SECTION } from "../../settings";

export interface IStateSettings extends IListSettings {
  isFading: boolean;
  bottomPanel: number;
  visiblePercent: number;
  minimumViewTime: number;
  coversViewport: boolean;
  startThreshold: number;
  endThreshold: number;
}

export const STATE_DEFAULTS: IStateSettings = {
  ...LIST_DEFAULTS,
  isFading: true,
  bottomPanel: 0,
  visiblePercent: 50,
  minimumViewTime: 100,
  coversViewport: false,
  startThreshold: 0.5,
  endThreshold: 0.5,
};

export const STATE_SECTIONS: readonly ISettingsSection<IStateSettings>[] = [
  {
    title: "Видимость строки: useAnchorListItemVisibility",
    fields: [
      {
        kind: "toggle",
        key: "isFading",
        title: "Гасить строки у кромок",
        hint: "Полоса справа — доля строки на экране",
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
  {
    title: "Порог видимости: viewabilityPairs",
    fields: [
      {
        kind: "choice",
        key: "visiblePercent",
        title: "Видна хотя бы на, %",
        options: [
          { value: 1, title: "1" },
          { value: 50, title: "50" },
          { value: 100, title: "100" },
        ],
      },
      {
        kind: "toggle",
        key: "coversViewport",
        title: "Считать долю экрана, а не строки",
        hint: "viewAreaCoveragePercentThreshold",
      },
      {
        kind: "choice",
        key: "minimumViewTime",
        title: "И не меньше, мс",
        options: [
          { value: 0, title: "0" },
          { value: 100, title: "100" },
          { value: 1000, title: "1000" },
        ],
      },
    ],
  },
  {
    title: "Пороги «близко к кромке», экранов",
    fields: [
      {
        kind: "choice",
        key: "startThreshold",
        title: "К началу",
        options: [
          { value: 0.1, title: "0,1" },
          { value: 0.5, title: "0,5" },
          { value: 2, title: "2" },
        ],
      },
      {
        kind: "choice",
        key: "endThreshold",
        title: "К концу",
        options: [
          { value: 0.1, title: "0,1" },
          { value: 0.5, title: "0,5" },
          { value: 2, title: "2" },
        ],
      },
    ],
  },
  LIST_SECTION,
];
