import type { FC } from "react";
import { memo } from "react";

import { ActionChip, Toolbar } from "../../ui";
import type { IBotAnswer } from "./useBotAnswer";
import type { IIncoming } from "./useIncoming";

interface IChatToolbarProps {
  incoming: IIncoming;
  bot: IBotAnswer;
  removedCount: number;
  onRestore: () => void;
  onFill: () => void;
  onOpenFar: () => void;
}

/** Действия, которых нет в самом чате: за сервер и за собеседника. */
export const ChatToolbar: FC<IChatToolbarProps> = memo(
  ({ incoming, bot, removedCount, onRestore, onFill, onOpenFar }) => (
    <Toolbar>
      <ActionChip
        tone={"accent"}
        title={incoming.isLive ? "Стоп" : "Живые"}
        onPress={incoming.toggleLive}
      />
      <ActionChip title={"+1"} onPress={() => incoming.receive(1)} />
      <ActionChip title={"+10"} onPress={() => incoming.receive(10)} />
      <ActionChip
        title={bot.isStreaming ? "Прервать бота" : "Спросить бота"}
        onPress={bot.isStreaming ? bot.stop : bot.ask}
      />
      <ActionChip title={"Набрать 5 строк"} onPress={onFill} />
      <ActionChip title={"К давнему сообщению"} onPress={onOpenFar} />
      <ActionChip
        title={`Вернуть удалённое${removedCount > 0 ? ` (${removedCount})` : ""}`}
        disabled={removedCount === 0}
        onPress={onRestore}
      />
    </Toolbar>
  ),
);

ChatToolbar.displayName = "ChatToolbar";
