import type { FC } from "react";

import { ComposerInsetDemo } from "./ComposerInsetDemo";
import { EndlessFeedDemo } from "./EndlessFeedDemo";
import { HoldPositionDemo } from "./HoldPositionDemo";
import { HorizontalRailDemo } from "./HorizontalRailDemo";
import { HorizontalStickyDemo } from "./HorizontalStickyDemo";
import { ItemVisibilityDemo } from "./ItemVisibilityDemo";
import { JumpToMessageDemo } from "./JumpToMessageDemo";
import { LiveChatDemo } from "./LiveChatDemo";
import { LiveStateDemo } from "./LiveStateDemo";
import { PinnedAnchorsDemo } from "./PinnedAnchorsDemo";
import { RestorePositionDemo } from "./RestorePositionDemo";
import { SendCollapseDemo } from "./SendCollapseDemo";
import { SizeCacheDemo } from "./SizeCacheDemo";
import { StreamingDemo } from "./StreamingDemo";
import { ThroughputDemo } from "./ThroughputDemo";

/** Идентификатор стенда; он же ключ маршрута. */
export type DemoId =
  | "live-chat"
  | "streaming"
  | "send-collapse"
  | "restore-position"
  | "size-cache"
  | "endless-feed"
  | "hold-position"
  | "composer-inset"
  | "pinned-anchors"
  | "live-state"
  | "item-visibility"
  | "jump-to-message"
  | "horizontal-rail"
  | "horizontal-sticky"
  | "throughput";

/** Что нужно витрине о каждом стенде. */
export interface IDemoEntry {
  id: DemoId;
  title: string;
  description: string;
  /** Пропы списка, ради которых стенд и написан. */
  covers: string[];
  screen: FC<{ onBack: () => void }>;
}

export const DEMOS: IDemoEntry[] = [
  {
    id: "live-chat",
    title: "Живой чат",
    description:
      "Мессенджер целиком: живые сообщения, история в обе стороны, даты и аватары у кромок, переход к ответу, панель ввода",
    covers: [
      "sticky",
      "maintainScrollAtEnd",
      "maintainVisibleContentPosition",
      "insetEnd",
      "scrollToKey",
    ],
    screen: LiveChatDemo,
  },
  {
    id: "streaming",
    title: "Стриминг и размеры",
    description:
      "Ответ бота растёт по частям, длинные сообщения раскрываются по нажатию — плавно и без сдвига ленты",
    covers: [
      "animateItemResize",
      "useAnchorListItemReveal",
      "maintainScrollAtEnd",
    ],
    screen: StreamingDemo,
  },
  {
    id: "send-collapse",
    title: "Отправка многострочного",
    description:
      "Поле схлопывается, пока в ленту встаёт сообщение: оно обязано оказаться целиком над панелью",
    covers: ["insetEnd", "maintainScrollAtEnd"],
    screen: SendCollapseDemo,
  },
  {
    id: "restore-position",
    title: "Стартовая позиция",
    description:
      "Первое открытие — на заданной строке; дальше позиция запоминается при уходе и восстанавливается к первому кадру",
    covers: ["initialScroll", "getScrollAnchor"],
    screen: RestorePositionDemo,
  },
  {
    id: "size-cache",
    title: "Кэш измерений",
    description:
      "Размеры строк переживают уход с экрана: возврат открывает список на месте с первой попытки",
    covers: ["sizeCache", "initialScroll", "getScrollAnchor", "onLoad"],
    screen: SizeCacheDemo,
  },
  {
    id: "endless-feed",
    title: "Подгрузка с обеих сторон",
    description:
      "Спиннеры на обеих кромках; удержание позиции выключается тумблером",
    covers: [
      "onStartReached",
      "onEndReached",
      "maintainVisibleContentPosition",
    ],
    screen: EndlessFeedDemo,
  },
  {
    id: "hold-position",
    title: "Компенсация позиции",
    description: "Вставка, удаление и рост строк выше вьюпорта и на экране",
    covers: ["maintainVisibleContentPosition", "getFixedItemSize"],
    screen: HoldPositionDemo,
  },
  {
    id: "composer-inset",
    title: "Нижний отступ",
    description: "Панель ввода и клавиатура: контент не должен уходить под них",
    covers: [
      "ListFooterComponent",
      "insetEnd",
      "maintainScrollAtEnd",
      "alignItemsAtEnd",
    ],
    screen: ComposerInsetDemo,
  },
  {
    id: "pinned-anchors",
    title: "Прилипание",
    description: "Даты у верхней кромки, аватарки групп у нижней",
    covers: ["sticky", "renderOverlay", "stickyOffset", "stickyPinned"],
    screen: PinnedAnchorsDemo,
  },
  {
    id: "live-state",
    title: "Состояние списка",
    description: "UI-поток без рендеров рядом с подпиской из React",
    covers: ["sharedValues", "state", "viewabilityPairs"],
    screen: LiveStateDemo,
  },
  {
    id: "item-visibility",
    title: "Видимость строки",
    description:
      "Доля строки во вьюпорте на UI-потоке: затухание у кромок, панель снизу, прилипший заголовок",
    covers: ["useAnchorListItemVisibility", "insetEnd", "sticky"],
    screen: ItemVisibilityDemo,
  },
  {
    id: "jump-to-message",
    title: "Переход к сообщению",
    description:
      "Скролл по ключу, индексу и к концу контента с подсветкой цели; опрос геометрии",
    covers: [
      "scrollToKey",
      "highlight",
      "highlightKey",
      "useAnchorListItemHighlight",
    ],
    screen: JumpToMessageDemo,
  },
  {
    id: "horizontal-rail",
    title: "Горизонтальная ось",
    description:
      "Лента карточек: подгрузка слева и справа, компенсация позиции и замер по ширине",
    covers: ["horizontal", "maintainVisibleContentPosition", "onStartReached"],
    screen: HorizontalRailDemo,
  },
  {
    id: "horizontal-sticky",
    title: "Прилипание по горизонтали",
    description:
      "Месяцы у левой кромки, метки групп у правой — те же два режима, другая ось",
    covers: ["horizontal", "sticky", "renderOverlay", "stickyOffset"],
    screen: HorizontalStickyDemo,
  },
  {
    id: "throughput",
    title: "Нагрузка",
    description: "Тысяча сообщений и подгрузка в обе стороны, без настроек",
    covers: ["recycleItems", "drawDistance", "anchorListPerf"],
    screen: ThroughputDemo,
  },
];
