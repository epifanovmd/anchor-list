import type { FC } from "react";
import { memo } from "react";
import { StyleSheet, View } from "react-native";

import { Txt, useTheme } from "../../ui";
import type { IChatMessage } from "./chat-message";
import { isCollapsible } from "./chat-message";
import { MessageStatus } from "./MessageStatus";

interface IChatBubbleFooterProps {
  message: IChatMessage;
}

/** Подпись времени: у растущего и правленого сообщения она своя. */
const noteOf = ({ isStreaming, isEdited, time }: IChatMessage): string => {
  if (isStreaming) return "печатает…";

  return isEdited ? `изменено ${time}` : time;
};

/** Низ пузыря: реакции, раскрытие, время и доставка. */
export const ChatBubbleFooter: FC<IChatBubbleFooterProps> = memo(
  ({ message }) => {
    const { palette } = useTheme();

    return (
      <View style={ss.row}>
        {message.reactions?.map(emoji => (
          <View
            key={emoji}
            style={[ss.reaction, { backgroundColor: palette.background }]}
          >
            <Txt role={"caption"}>{emoji}</Txt>
          </View>
        ))}
        {isCollapsible(message) ? (
          <Txt role={"caption"} style={{ color: palette.accent }}>
            {message.isExpanded ? "Свернуть" : "Показать целиком"}
          </Txt>
        ) : null}
        <Txt role={"caption"} muted style={ss.time}>
          {noteOf(message)}
        </Txt>
        {message.delivery ? (
          <MessageStatus status={message.delivery} color={palette.textMuted} />
        ) : null}
      </View>
    );
  },
);

ChatBubbleFooter.displayName = "ChatBubbleFooter";

const ss = StyleSheet.create({
  reaction: { borderRadius: 9, paddingHorizontal: 6, paddingVertical: 1 },
  row: { alignItems: "center", flexDirection: "row", gap: 6, minHeight: 26 },
  time: { marginLeft: "auto" },
});
