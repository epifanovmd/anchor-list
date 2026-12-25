import type { FC } from "react";
import { memo } from "react";
import { StyleSheet, View } from "react-native";

import { Avatar } from "../ui";
import type { LiveChatRowData } from "./live-chat-data";
import { LIVE_AVATAR_SIZE } from "./live-chat-data";

interface ILiveAvatarProps {
  row: LiveChatRowData;
}

/** Аватар у кромки: его рисует слой списка на том же месте, что и в строке. */
export const LiveAvatar: FC<ILiveAvatarProps> = memo(({ row }) =>
  row.type === "message" ? (
    <View style={ss.slot}>
      <Avatar name={row.message.author} size={LIVE_AVATAR_SIZE} />
    </View>
  ) : null,
);

LiveAvatar.displayName = "LiveAvatar";

const ss = StyleSheet.create({ slot: { paddingLeft: 8 } });
