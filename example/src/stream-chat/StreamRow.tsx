import { useAnchorListItemReveal } from "@epifanovmd/anchor-list";
import type { FC } from "react";
import { memo } from "react";
import { StyleSheet, View } from "react-native";
import type { SharedValue } from "react-native-reanimated";
import Animated from "react-native-reanimated";

import { GroupAvatar } from "../rows";
import { Txt, useTheme } from "../ui";
import type { StreamRowData } from "./stream-data";
import { StreamBubble } from "./StreamBubble";

export const BOT_AVATAR_SIZE = 34;
export const BOT_NAME = "Бот";

interface IStreamRowProps {
  row: StreamRowData;
  stickyOffset?: SharedValue<number>;
  stickyPinned?: SharedValue<boolean>;
  onToggle: (id: string) => void;
}

/** Строка чата с ботом: дата, вопрос или ответ с аватаром. */
export const StreamRow: FC<IStreamRowProps> = memo(
  ({ row, stickyOffset, stickyPinned, onToggle }) => {
    const { palette } = useTheme();
    // Аватар стоит у низа ответа — и у открывающегося тоже.
    const { edgeStyle } = useAnchorListItemReveal();

    if (row.type === "day") {
      return (
        <View style={ss.day}>
          <View style={[ss.pill, { backgroundColor: palette.pill }]}>
            <Txt role={"caption"}>{row.title}</Txt>
          </View>
        </View>
      );
    }

    return (
      <View style={[ss.message, row.message.own && ss.own]}>
        {row.message.own ? null : (
          <Animated.View style={[ss.avatar, edgeStyle]}>
            <GroupAvatar
              name={BOT_NAME}
              size={BOT_AVATAR_SIZE}
              stickyOffset={stickyOffset}
              stickyPinned={stickyPinned}
            />
          </Animated.View>
        )}
        <StreamBubble message={row.message} onToggle={onToggle} />
      </View>
    );
  },
);

StreamRow.displayName = "StreamRow";

const ss = StyleSheet.create({
  avatar: { justifyContent: "flex-end", width: BOT_AVATAR_SIZE + 8 },
  day: { alignItems: "center", paddingVertical: 4 },
  message: { flexDirection: "row", paddingHorizontal: 8 },
  own: { justifyContent: "flex-end" },
  pill: { borderRadius: 12, paddingHorizontal: 12, paddingVertical: 4 },
});
