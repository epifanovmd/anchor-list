import type { FC } from "react";
import { memo } from "react";
import { StyleSheet, View } from "react-native";
import type { SharedValue } from "react-native-reanimated";

import { GroupAvatar } from "../rows";
import { Txt, useTheme } from "../ui";
import type { LiveChatRowData } from "./live-chat-data";
import { LIVE_AVATAR_SIZE } from "./live-chat-data";
import { LiveBubble } from "./LiveBubble";

interface ILiveChatRowProps {
  row: LiveChatRowData;
  stickyOffset?: SharedValue<number>;
  stickyPinned?: SharedValue<boolean>;
  onPress: (seq: number) => void;
  onReplyPress: (seq: number) => void;
}

/** Строка живого чата: сообщение, дата или граница непрочитанного. */
export const LiveChatRow: FC<ILiveChatRowProps> = memo(
  ({ row, stickyOffset, stickyPinned, onPress, onReplyPress }) => {
    const { palette } = useTheme();

    if (row.type === "day") {
      return (
        <View style={ss.center}>
          <View style={[ss.pill, { backgroundColor: palette.pill }]}>
            <Txt role={"caption"}>{row.title}</Txt>
          </View>
        </View>
      );
    }

    if (row.type === "unread") {
      return (
        <View style={[ss.unread, { backgroundColor: palette.panel }]}>
          <Txt role={"caption"} muted>
            {"Непрочитанные сообщения"}
          </Txt>
        </View>
      );
    }

    const { message, isGroupHead, isGroupTail } = row;

    return (
      <View style={[ss.message, message.own && ss.own]}>
        {message.own ? null : (
          <View style={ss.avatar}>
            {isGroupTail ? (
              <GroupAvatar
                name={message.author}
                size={LIVE_AVATAR_SIZE}
                stickyOffset={stickyOffset}
                stickyPinned={stickyPinned}
              />
            ) : null}
          </View>
        )}
        <LiveBubble
          message={message}
          withAuthor={!message.own && isGroupHead}
          onPress={onPress}
          onReplyPress={onReplyPress}
        />
      </View>
    );
  },
);

LiveChatRow.displayName = "LiveChatRow";

const ss = StyleSheet.create({
  avatar: { justifyContent: "flex-end", width: LIVE_AVATAR_SIZE + 8 },
  center: { alignItems: "center", paddingVertical: 4 },
  message: { flexDirection: "row", paddingHorizontal: 8 },
  own: { justifyContent: "flex-end" },
  pill: { borderRadius: 12, paddingHorizontal: 12, paddingVertical: 4 },
  unread: { alignItems: "center", paddingVertical: 4 },
});
