import type { FC } from "react";
import { memo } from "react";
import { StyleSheet, View } from "react-native";

import { Avatar } from "../../ui";
import type { ChatFeedRowData } from "./chat-feed";
import { AVATAR_SIZE } from "./chat-feed";

interface IChatAvatarProps {
  row: ChatFeedRowData;
}

/** Аватар у кромки: его рисует слой списка на том же месте, что и в строке. */
export const ChatAvatar: FC<IChatAvatarProps> = memo(({ row }) =>
  row.type === "message" ? (
    <View style={ss.slot}>
      <Avatar name={row.message.author} size={AVATAR_SIZE} />
    </View>
  ) : null,
);

ChatAvatar.displayName = "ChatAvatar";

const ss = StyleSheet.create({ slot: { paddingLeft: 8 } });
