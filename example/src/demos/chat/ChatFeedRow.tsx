import { useAnchorListItemReveal } from "@epifanovmd/anchor-list";
import type { FC } from "react";
import { memo } from "react";
import { StyleSheet, View } from "react-native";
import type { SharedValue } from "react-native-reanimated";
import Animated from "react-native-reanimated";

import { GroupAvatar } from "../../rows";
import { Txt, useTheme } from "../../ui";
import type { ChatFeedRowData } from "./chat-feed";
import { AVATAR_SIZE } from "./chat-feed";
import type { IChatMessage } from "./chat-message";
import { ChatBubble } from "./ChatBubble";

interface IChatFeedRowProps {
  row: ChatFeedRowData;
  stickyOffset?: SharedValue<number>;
  stickyPinned?: SharedValue<boolean>;
  onPress: (message: IChatMessage) => void;
  onLongPress: (message: IChatMessage) => void;
  onReplyPress: (seq: number) => void;
}

/** Строка чата: сообщение, дата или граница непрочитанного. */
export const ChatFeedRow: FC<IChatFeedRowProps> = memo(
  ({ row, stickyOffset, stickyPinned, onPress, onLongPress, onReplyPress }) => {
    const { palette } = useTheme();
    // Аватар стоит у низа ответа — и у открывающегося тоже.
    const { edgeStyle } = useAnchorListItemReveal();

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
          <Animated.View style={[ss.avatar, edgeStyle]}>
            {isGroupTail ? (
              <GroupAvatar
                name={message.author}
                size={AVATAR_SIZE}
                stickyOffset={stickyOffset}
                stickyPinned={stickyPinned}
              />
            ) : null}
          </Animated.View>
        )}
        <ChatBubble
          message={message}
          withAuthor={!message.own && isGroupHead}
          onPress={onPress}
          onLongPress={onLongPress}
          onReplyPress={onReplyPress}
        />
      </View>
    );
  },
);

ChatFeedRow.displayName = "ChatFeedRow";

const ss = StyleSheet.create({
  avatar: { justifyContent: "flex-end", width: AVATAR_SIZE + 8 },
  center: { alignItems: "center", paddingVertical: 4 },
  message: { flexDirection: "row", paddingHorizontal: 8 },
  own: { justifyContent: "flex-end" },
  pill: { borderRadius: 12, paddingHorizontal: 12, paddingVertical: 4 },
  unread: { alignItems: "center", paddingVertical: 4 },
});
