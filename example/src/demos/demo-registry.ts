import type { FC } from "react";

import { AppearanceDemo } from "./appearance";
import { ChatDemo } from "./chat";
import type { IDemoScreenProps } from "./demo-types";
import { HoldPositionDemo } from "./hold-position";
import { LoadDemo } from "./load";
import { NavigationDemo } from "./navigation";
import { RailDemo } from "./rail";
import { StateDemo } from "./state";
import { StickyDemo } from "./sticky";

/** Идентификатор стенда; он же ключ маршрута. */
export type DemoId =
  | "chat"
  | "hold-position"
  | "navigation"
  | "sticky"
  | "rail"
  | "state"
  | "appearance"
  | "load";

/** Что нужно витрине о каждом стенде. */
export interface IDemoEntry {
  id: DemoId;
  title: string;
  description: string;
  /** Цвет метки на карточке. */
  color: string;
  /** Пропы и методы, ради которых стенд и написан. */
  covers: readonly string[];
  screen: FC<IDemoScreenProps>;
}

export const DEMOS: readonly IDemoEntry[] = [
  {
    id: "chat",
    title: "Чат",
    description:
      "Мессенджер целиком: живые сообщения, ответ бота по частям, правка и удаление, история в обе стороны, клавиатура",
    color: "#2F6FED",
    covers: ["maintainScrollAtEnd", "animateItemResize", "insetEnd"],
    screen: ChatDemo,
  },
  {
    id: "hold-position",
    title: "Компенсация позиции",
    description:
      "Вставка, удаление, рост и их сочетания в любом месте списка. Стенд сам меряет, устояла ли строка",
    color: "#12805C",
    covers: ["maintainVisibleContentPosition", "onStartReached"],
    screen: HoldPositionDemo,
  },
  {
    id: "navigation",
    title: "Переходы и позиция",
    description:
      "Переход к любой строке, подсветка цели, открытие на заданном месте и возврат туда, где закрыли",
    color: "#8E5BF0",
    covers: ["scrollToKey", "initialScroll", "sizeCache"],
    screen: NavigationDemo,
  },
  {
    id: "sticky",
    title: "Прилипание",
    description:
      "Даты у верхней кромки, аватары групп у нижней, панели, которые двигают кромки",
    color: "#C2571A",
    covers: ["sticky", "stickyOffset", "renderOverlay"],
    screen: StickyDemo,
  },
  {
    id: "rail",
    title: "Лента карточек",
    description:
      "Горизонтальный список: притяжение к карточке, карусель, подгрузка и прилипание по бокам",
    color: "#C93681",
    covers: ["horizontal", "snap"],
    screen: RailDemo,
  },
  {
    id: "state",
    title: "Состояние и видимость",
    description:
      "Все сигналы списка на UI-потоке и в React, строки гаснут по видимой доле",
    color: "#0E7C9B",
    covers: ["sharedValues", "state", "viewabilityPairs"],
    screen: StateDemo,
  },
  {
    id: "appearance",
    title: "Оформление списка",
    description:
      "Шапка, подвал, заглушка, разделители, отступы и состояние строки при переработке ячеек",
    color: "#A15C07",
    covers: ["ListHeaderComponent", "getItemGap", "useAnchorListItemState"],
    screen: AppearanceDemo,
  },
  {
    id: "load",
    title: "Нагрузка",
    description:
      "До 50 000 строк, тяжёлый рендер, автопрокрутка и числа замера на экране",
    color: "#C93636",
    covers: ["recycleItems", "drawDistance", "anchorListPerf"],
    screen: LoadDemo,
  },
];
