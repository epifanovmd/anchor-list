import type { FC } from "react";

import { SettingsForm, useSettings } from "../../settings";
import { DebugToggles, Screen } from "../../ui";
import type { IDemoScreenProps } from "../demo-types";
import { CHAT_DEFAULTS, CHAT_SECTIONS, getChatListKey } from "./chat-settings";
import { ChatStage } from "./ChatStage";

/**
 * Стенд чата: всё сразу, как в мессенджере.
 *
 * Сообщения приходят, пока читаешь историю, ответ бота растёт по частям, поле
 * ввода схлопывается при отправке, переход к ответу открывает далёкий кусок
 * переписки. Каждая механика по отдельности работает на своём стенде — здесь
 * видно, не мешают ли они друг другу.
 */
export const ChatDemo: FC<IDemoScreenProps> = ({ onBack }) => {
  const settings = useSettings(CHAT_DEFAULTS);

  return (
    <Screen
      title={"Чат"}
      onBack={onBack}
      settings={
        <>
          <SettingsForm sections={CHAT_SECTIONS} settings={settings} />
          <DebugToggles
            channels={["scroll", "mvcp", "insets", "sticky", "initial"]}
          />
        </>
      }
    >
      <ChatStage
        key={getChatListKey(settings.values)}
        settings={settings.values}
      />
    </Screen>
  );
};

ChatDemo.displayName = "ChatDemo";
